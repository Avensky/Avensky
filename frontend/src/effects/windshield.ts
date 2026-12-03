// The paired blades share a sweep angle. A single strip records how much
// rain has accumulated at each angle since a blade last crossed it.
export const sweepBins = 128;

// Game animation tuning, not timings specified by the FR-S owner's manual.
// The two-bit cockpit protocol maps to OFF / INT / LO / HI.
const period = [0, 1.3, 1.3, .8];
const singlePeriod = .85;
const epsilon = 1e-8;

export function automaticPeriod(rain: number) {
  return rain < .035 ? 0 : 2.45 - Math.min(1, rain) * 1.65;
}

export class Windshield {
  readonly levels = new Uint8Array(sweepBins);
  private readonly wet = new Float32Array(sweepBins);
  private time: number | null = null;
  private elapsed = 0;
  private duration = 0;
  private dwell = 0;
  private pendingPasses = 0;
  private washerHeld = false;
  private mistHeld = false;
  water = 0;
  sweep = 0;

  get active() { return this.duration > 0; }

  /** A new world/session may explicitly reset the glass. Presentation-clock
   * jitter is not a new session and must never reset a moving blade. */
  reset() {
    this.time = null;
    this.elapsed = this.duration = this.dwell = this.pendingPasses = 0;
    this.water = this.sweep = 0;
    this.washerHeld = this.mistHeld = false;
    this.wet.fill(0);
    this.levels.fill(0);
  }

  step(time: number, rain: number, manual: number | null, wash: boolean, once: boolean, intervalSeconds = 3) {
    if (!Number.isFinite(time)) return;
    rain = Number.isFinite(rain) ? Math.min(1, Math.max(0, rain)) : 0;
    const speed = manual === null ? automaticPeriod(rain) : period[manual] ?? 0;
    const interval = Number.isFinite(intervalSeconds) ? Math.min(10, Math.max(2, intervalSeconds)) : 3;
    if (this.time === null) {
      this.time = time;
      this.water = rain * .55;
      this.wet.fill(this.water);
      this.levels.fill(this.water * 255);
    }
    if (time < this.time) return;

    // A held MIST bit is one request. Pulling the washer keeps wiping; release
    // adds two complete passes after the current one. Neither changes a
    // running pass's duration, even when the control changes at the reversal.
    if (once && !this.mistHeld && !wash) this.pendingPasses++;
    if (!wash && this.washerHeld) this.pendingPasses = Math.max(this.pendingPasses, 2);
    this.mistHeld = once;
    this.washerHeld = wash;

    // The adaptive snapshot buffer can move presentation time backwards.
    // Freeze until it catches up. A stalled clock likewise freezes both water
    // and blades. After a long gap, resume the existing pass visibly instead
    // of snapping it to park or skipping several unseen cycles.
    const delta = time - this.time;
    if (delta <= 0) return;
    this.time = time;
    let remaining = delta > 1 ? .1 : delta;
    const rate = wash ? 5 : rain > 0 ? rain * .82 : -.35;
    if (manual !== 1 || wash || this.pendingPasses) this.dwell = 0;

    while (remaining > epsilon) {
      if (!this.duration) {
        if (this.dwell > epsilon) {
          const wait = Math.min(remaining, this.dwell);
          this.accumulate(rate * wait);
          this.dwell -= wait;
          remaining -= wait;
          continue;
        }
        this.dwell = 0;
        if (wash) this.duration = singlePeriod;
        else if (this.pendingPasses) {
          this.pendingPasses--;
          this.duration = singlePeriod;
        } else this.duration = speed;
        if (!this.duration) {
          this.accumulate(rate * remaining);
          break;
        }
      }

      const previous = this.elapsed / this.duration;
      const advance = Math.min(remaining, this.duration - this.elapsed);
      this.accumulate(rate * advance);
      this.elapsed += advance;
      remaining -= advance;
      const phase = Math.min(1, this.elapsed / this.duration);
      const oldSweep = this.sweep;
      this.sweep = .5 - .5 * Math.cos(2 * Math.PI * phase);
      const low = Math.min(oldSweep, this.sweep);
      const high = previous < .5 && phase >= .5 ? 1 : Math.max(oldSweep, this.sweep);
      const from = Math.floor(low * (sweepBins - 1)), to = Math.ceil(high * (sweepBins - 1));
      this.wet.fill(0, from, to + 1);

      if (phase >= 1 - epsilon) {
        // Adopt the next mode/speed only after a complete outward and return
        // pass. Carry leftover seconds, not a fraction of the old speed.
        this.elapsed = this.duration = this.sweep = 0;
        this.dwell = manual === 1 && !wash && !this.pendingPasses ? interval : 0;
      }
    }
    for (let i = 0; i < sweepBins; i++) this.levels[i] = this.wet[i] * 255;
  }

  private accumulate(amount: number) {
    this.water = Math.min(1, Math.max(0, this.water + amount));
    for (let i = 0; i < sweepBins; i++) this.wet[i] = Math.min(1, Math.max(0, this.wet[i] + amount));
  }
}
