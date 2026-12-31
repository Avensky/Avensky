import { busSpot, type BusSpot } from "./busLayout.ts";

const duration = 1.8;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function ease(t: number, start: number, end: number) {
  const x = Math.min(1, Math.max(0, (t - start) / (end - start)));
  return x * x * (3 - 2 * x);
}

/** Keep a single reversible playhead. An authoritative change of mind midway
 * through a step retraces that step without cutting to either endpoint. */
export function advanceBusMotion(progress: number, standing: boolean, deltaSeconds: number, reducedMotion = false) {
  if (reducedMotion) return standing ? 1 : 0;
  const step = Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) / duration : 0;
  return standing ? Math.min(1, progress + step) : Math.max(0, progress - step);
}

/** On an open bench, lean forward with both soles planted. Take a
 * staggered step straight away from the cushion, without an aisle sidestep. */
export function benchStride(seat: BusSpot, t: number) {
  const rise = ease(t, .12, .57), walk = ease(t, .47, .97);
  const lean = .30 * ease(t, 0, .18) * (1 - ease(t, .18, .56));
  const from = seat.position[2], step = from + .423;
  function foot(sign: number) {
    const shift = ease(t, sign > 0 ? .47 : .72, sign > 0 ? .72 : .97);
    return { x: sign * .11, z: mix(step, -.04 + .055 * sign, shift), lift: .20 * shift * (1 - shift) };
  }
  const z = mix(from, step, ease(t, .05, .51)) - step * walk;
  const dip = .015 * rise * (1 - walk) + .84 * step * step * walk * (1 - walk);
  return { x: 0, z, left: foot(1), right: foot(-1), rise, lean, turn: 0, dip, reach: 0 };
}

/** Bus-local metres. Shift weight over the planted feet before lifting off
 * the cushion. Two pairs of steps clear the bench and settle under the strap.
 * Narrow seats reach the aisle in the first pair, then step along it. */
export function busStride(seat: BusSpot, aisle: BusSpot, t: number) {
  const [sx,,sz] = seat.position, [ax,,az] = aisle.position;
  const midX = Math.abs(ax - sx) > .7 ? (sx + ax) / 2 : ax;
  // Only the first row opens onto the vestibule. Further back, rise short
  // of the next seat back and finish the sideways step before turning up
  // the aisle past the inboard passenger.
  const forward = seat === busSpot(0, false) ? .423 : .30;
  const turnPastSeat = midX !== ax && az > sz + forward;
  const rise = ease(t, .1, .36);
  const lean = .28 * ease(t, 0, .13) * (1 - ease(t, .13, .35));
  const out = ease(t, .32, .64), settle = ease(t, .64, .96);
  const x = mix(mix(sx, midX, out), ax, settle);
  const z = mix(sz + forward * ease(t, .035, .32), az, turnPastSeat ? settle * settle : settle);
  function foot(sign: number) {
    const delay = Math.sign(ax - sx) === sign ? 0 : .16;
    const first = ease(t - delay, .32, .48), second = ease(t - delay, .64, .8);
    return {
      x: mix(mix(sx, midX, first), ax, second) + .11 * sign,
      z: mix(sz + mix(.423, forward, first), az - .04 + .055 * sign, second),
      lift: .24 * (first * (1 - first) + second * (1 - second)),
    };
  }
  // Bend both knees while the feet are apart. Ease through each contact
  // instead of abruptly switching legs at the lowest point of the stride.
  const second = (ax - midX) ** 2 + (az - sz - forward) ** 2;
  const dip = .013 * rise * (1 - ease(t, .87, .96)) +
    .68 * (midX - sx) ** 2 * out * (1 - out) + .8 * second * settle * (1 - settle);
  const turn = .19 * Math.sign(ax - sx) * ease(t, .12, .37) * (1 - ease(t, .62, .92));
  return { x, z, left: foot(1), right: foot(-1), rise, lean, turn, dip, reach: ease(t, .68, .98) };
}

export function busMotionEye(index: number, progress: number): [number, number, number] {
  const seat = busSpot(index, false), aisle = busSpot(index, true);
  if (progress <= 0) return seat.eye;
  if (progress >= 1) return aisle.eye;
  const { x, z, rise, lean, dip } = busStride(seat, aisle, progress);
  return [x, mix(seat.eye[1], aisle.eye[1], rise) - dip - .55 * (1 - Math.cos(lean)),
    z + .095 + .55 * Math.sin(lean)];
}
