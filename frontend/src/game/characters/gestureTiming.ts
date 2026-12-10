import { Quaternion, type AnimationClip } from "three";

/** Ease into holds and changes of direction. Moving body, finger and prop
 * transforms share one clock so a prop stays synchronized with its grip.
 * Preserve exact authored keys, face curves and discrete events. */
export function easeGestureTurns(clip: AnimationClip, bodyTracks: number) {
  const times = clip.tracks[0]?.times;
  if (!times || times.length < 3) return;
  const last = times.length - 1;
  const before = new Float64Array(times.length), after = new Float64Array(times.length);
  const dot = new Float64Array(times.length);
  // Compare angular motion in the tangent plane of the current rotation.
  // Choose the short arc because q and -q describe the same orientation.
  for (let j = 0; j < bodyTracks; j++) {
    const q = clip.tracks[j].values;
    for (let i = 0; i <= last; i++) {
      const k = i * 4, a = i ? k - 4 : k, b = i < last ? k + 4 : k;
      let da = 0, db = 0;
      for (let c = 0; c < 4; c++) {
        da += q[k + c] * q[a + c];
        db += q[k + c] * q[b + c];
      }
      for (let c = 0; c < 4; c++) {
        const x = (da * q[k + c] - q[a + c]) * Math.sign(da || 1);
        const y = (q[b + c] - db * q[k + c]) * Math.sign(db || 1);
        before[i] += x * x;
        after[i] += y * y;
        dot[i] += x * y;
      }
    }
  }
  const ease = Array.from(dot, (product, i) => {
    if (before[i] + after[i] < .001) return 0;
    if (Math.min(before[i], after[i]) < 1e-6) return .6;
    const cosine = product / Math.sqrt(before[i] * after[i]);
    return Math.max(0, Math.min(.6, (.45 - cosine) * .55));
  });
  const clock: number[] = [], samples: number[] = [];
  for (let i = 0; i < last; i++) {
    clock.push(times[i]); samples.push(i);
    const span = times[i + 1] - times[i];
    if (span < .12) continue;
    // Keep most of each stroke at cruising speed. Short beats and
    // continuous travel pass through without a pause at every key.
    const dt = Math.min(.075, span * .15);
    if (ease[i] > .06) {
      clock.push(times[i] + dt);
      samples.push(i + dt / span * (1 - ease[i]));
    }
    if (ease[i + 1] > .06) {
      clock.push(times[i + 1] - dt);
      samples.push(i + 1 - dt / span * (1 - ease[i + 1]));
    }
  }
  clock.push(times[last]); samples.push(last);
  if (clock.length === times.length) return;
  const start = new Quaternion(), end = new Quaternion();
  for (const track of clip.tracks) {
    const size = track.getValueSize();
    if ((size !== 3 && size !== 4) || track.times.length !== times.length) continue;
    const v = track.values;
    if (!v.some((value, i) => value !== v[i % size])) continue;
    const result = new Float32Array(samples.length * size);
    for (let j = 0; j < samples.length; j++) {
      const i = Math.floor(samples[j]), t = samples[j] - i, k = i * size;
      if (t === 0) {
        for (let c = 0; c < size; c++) result[j * size + c] = v[k + c];
      } else if (size === 4) {
        start.fromArray(v, k).slerp(end.fromArray(v, k + 4), t).toArray(result, j * size);
      } else {
        for (let c = 0; c < 3; c++) result[j * size + c] = v[k + c] + t * (v[k + 3 + c] - v[k + c]);
      }
    }
    track.times = new Float32Array(clock);
    track.values = result;
  }
}
