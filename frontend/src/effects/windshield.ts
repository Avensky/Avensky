// The paired blades share a sweep angle. A single strip records how much
// rain has accumulated at each angle since a blade last crossed it.
export const sweepBins = 128;
const period = [0, 2.25, 1.3, .8];

export function automaticPeriod(rain: number) {
  return rain < .035 ? 0 : 2.45 - Math.min(1, rain) * 1.65;
}

export class Windshield {
  readonly levels = new Uint8Array(sweepBins);
  private readonly wet = new Float32Array(sweepBins);
  private time = -1;
  private phase = 0;
  private duration = 0;
  private oneShot = false;
  private extraPass = false;
  water = 0;
  sweep = 0;

  step(time: number, rain: number, manual: number | null, wash: boolean, once: boolean) {
    // Use the buffered vehicle time. A stalled connection freezes the blades.
    if (this.time < 0 || time < this.time || time - this.time > 1) {
      this.time = time;
      this.phase = this.duration = this.sweep = 0;
      this.water = rain * .55;
      this.wet.fill(this.water);
      this.levels.fill(this.water * 255);
      this.oneShot = this.extraPass = false;
    }
    const dt = time - this.time;
    this.time = time;
    const speed = manual === null ? automaticPeriod(rain) : period[manual];
    if ((once || wash) && !this.oneShot) {
      this.duration = .85;
      this.extraPass = wash;
    }
    this.oneShot = once || wash;
    if (dt <= 0) return;
    const amount = (wash ? 5 : rain > 0 ? rain * .82 : -.35) * dt;
    if (!this.water && amount <= 0 && !this.duration && !speed) return;
    this.water = Math.min(1, Math.max(0, this.water + amount));

    // Stop only at the park position. Cover the full angular interval that
    // elapsed, including either reversal between consecutive rendered frames.
    const old = this.sweep;
    if (!this.duration) this.duration = speed;
    const prev = this.phase;
    this.phase += this.duration ? dt / this.duration : 0;
    const crossedTop = (prev < .5 && this.phase >= .5) || this.phase >= 1.5;
    const crossedPark = this.phase >= 1;
    if (crossedPark) {
      this.duration = this.extraPass ? .85 : speed;
      this.extraPass = false;
      this.phase = this.duration ? this.phase % 1 : 0;
    }
    this.sweep = .5 - .5 * Math.cos(2 * Math.PI * this.phase);
    const low = crossedPark ? 0 : Math.min(old, this.sweep);
    const high = crossedTop ? 1 : Math.max(old, this.sweep);
    const moving = old > 0 || this.sweep > 0 || crossedPark;
    const from = Math.floor(low * (sweepBins - 1)), to = Math.ceil(high * (sweepBins - 1));
    for (let i = 0; i < sweepBins; i++) {
      const cleared = moving && i >= from && i <= to;
      this.wet[i] = cleared ? 0 : Math.min(1, Math.max(0, this.wet[i] + amount));
      this.levels[i] = this.wet[i] * 255;
    }
  }
}
