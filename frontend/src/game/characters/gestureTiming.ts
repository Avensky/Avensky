import { Quaternion, type AnimationClip } from "three";
import type { Emote } from "./garageEmotes";

const zero = [0, 0, 0] as const;

// Decide where to slow down from the source pose. Basing this on fitted
// bones would retime the head and feet when an outfit changes mid-gesture.
function motionChannels([, p]: Emote["keys"][number]) {
  return [
    ...(p.head ?? zero), ...(p.torso ?? zero), ...(p.pelvis ?? zero),
    ...(p.leftHand ?? zero), ...(p.rightHand ?? zero),
    ...(p.left?.[0] ?? zero), ...(p.left?.[1] ?? zero), ...(p.right?.[0] ?? zero), ...(p.right?.[1] ?? zero),
    ...(p.leftPalm?.[0] ?? zero), ...(p.rightPalm?.[0] ?? zero),
    ...(p.wrists?.l ?? zero), ...(p.wrists?.r ?? zero), p.wristLeft ?? 0, p.wrist ?? 0,
    ...(p.prop?.offset ?? zero), ...(p.prop?.angles ?? zero),
    p.sway ?? 0, p.rise ?? 0, p.travel ?? 0, p.turn ?? 0,
  ];
}

/** Ease into holds and changes of direction. Moving body, finger and prop
 * transforms share one clock so a prop stays synchronized with its grip.
 * Preserve exact authored keys, face curves and discrete events. */
export function easeGestureTurns(clip: AnimationClip, keys: Emote["keys"]) {
  const times = clip.tracks[0]?.times;
  if (!times || times.length < 3 || times.length !== keys.length) return;
  const last = times.length - 1;
  const poses = keys.map(motionChannels);
  const ease = poses.map((pose, i) => {
    const a = poses[i - 1] ?? pose, b = poses[i + 1] ?? pose;
    let before = 0, after = 0, product = 0;
    for (let j = 0; j < pose.length; j++) {
      const x = pose[j] - a[j], y = b[j] - pose[j];
      before += x * x;
      after += y * y;
      product += x * y;
    }
    if (before + after < .001) return 0;
    if (Math.min(before, after) < 1e-6) return .6;
    const cosine = product / Math.sqrt(before * after);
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
