import { MathUtils } from "three";
import type { Emote } from "../characters/garageEmotes";
import type { HubMotionActor } from "./hubMotionPresentation";
import type { HubParkour } from "./hubStore";

type Pose = Emote["keys"][number][1];
const pairs = {
  wall_run: ["wallRunL", "wallRunR"],
  wall_kick: ["wallKickL", "wallKickR"],
  ledge_leap: ["ledgeLeapL", "ledgeLeapR"],
} as const;
export const AIR_ACTIONS = [...pairs.wall_run, ...pairs.wall_kick, ...pairs.ledge_leap] as const;
export const PARKOUR_CLIPS = [...AIR_ACTIONS, "wallHold", "downClimb", "releaseGrip", "heavyLand"] as const;
export type ParkourClip = typeof PARKOUR_CLIPS[number];
export function airAction(frame: HubParkour) {
  return pairs[frame.kind][frame.side === 1 ? 0 : 1];
}

const step = MathUtils.smoothstep;
const curls = (v: number) => [.14 + .2 * v, .64 * v, .83 * v, .91 * v, v] as const;

// All distances are local limb offsets. +X is the left side of these
// characters. The sign comes from the confirmed wall or leap direction.
function airborne(kind: HubParkour["kind"], side: number, p: number, scale: number): Pose {
  const leap = kind === "ledge_leap", kick = kind === "wall_kick";
  const sweep = Math.sin(Math.PI * p);
  const stride = Math.cos(2 * Math.PI * p);
  const push = kick ? 1 - step(p, .08, .72) : 1;
  const lean = leap ? -.18 * sweep : kick ? .32 * push : .21 + .05 * stride;
  function limb(sign: number) {
    const near = sign === side;
    const swing = near ? stride : -stride;
    if (leap) {
      const reach = step(p, near ? .04 : .35, near ? .47 : .90);
      const spread = (near ? .60 : -.32) * sweep;
      return {
        arm: [[sign * (.31 + spread), -.32 + .42 * reach, .74],
          [sign * (.19 + spread), .45 - .24 * reach, .85]] as const,
        foot: [side * (near ? .10 : -.08) * sweep, (.20 + (near ? .16 : .04) * sweep) * scale,
          (near ? .13 : -.16) * scale, 0, .18 * (1 - reach)] as const,
        curl: .27 * (1 - reach) + .04, roll: .09 * sweep,
      };
    }
    const drive = kick ? (near ? -push : push) : swing;
    return {
      arm: near
        ? [[sign * .30, -.38, -.55 + .22 * drive], [sign * .29, -.42, .49]] as const
        : [[sign * .55, -.48, .52 + .35 * drive], [sign * .23, .46 + .29 * drive, .70]] as const,
      foot: [sign * (near ? .12 * push : .026), scale * (near ? .37 + .08 * drive : .24 + .12 * drive),
        scale * (.28 * drive - .02), 0, .19 - .22 * drive] as const,
      curl: .30 + .13 * drive, roll: near ? 1.29 * push : .04,
    };
  }
  const l = limb(1), r = limb(-1);
  return {
    torso: [leap ? .16 : .24, side * (leap ? .22 * sweep : .11 * stride), side * lean],
    pelvis: [.04, -.07 * side * stride, side * lean * .30],
    head: [-.14, side * (leap ? .18 : -.13) * sweep, -side * lean * .74],
    left: l.arm, right: r.arm, feet: { l: l.foot, r: r.foot },
    knees: { l: [.17, 0, 1], r: [-.17, 0, 1] },
    footFacing: { l: [l.foot[4], 0, l.roll], r: [r.foot[4], 0, -r.roll] },
    toes: { l: -.06 + .08 * stride, r: -.06 - .08 * stride },
    wrists: { l: [.13 * sweep, -.06, .08 * stride], r: [.13 * sweep, .06, -.08 * stride] },
    fingerCurls: { l: curls(l.curl), r: curls(r.curl) },
  };
}

function vertical(name: "wallHold" | "downClimb" | "releaseGrip" | "heavyLand", p: number, scale: number): Pose {
  const drop = name === "releaseGrip", land = name === "heavyLand";
  const wave = Math.sin(2 * Math.PI * p);
  const swing = name === "downClimb" ? wave : .07 * wave;
  const load = land ? (.48 + .52 * step(p, 0, .22)) * (1 - step(p, .22, 1)) : 0;
  const release = step(p, 0, .86);
  const arm = (s: number) => {
    if (land) return [[s * (.29 + .18 * load), -.89, .16 + .20 * load],
      [s * .31, -.90 + .29 * load, .20 + .31 * load]] as const;
    if (drop) return [[s * (.37 + .48 * release), .17 - .68 * release, .67 - .48 * release],
      [s * (.19 + .43 * release), .50 - .96 * release, .85 - .55 * release]] as const;
    return [[s * .33, -.14 - .38 * s * swing, .74], [s * .22, .38 - .31 * s * swing, .84]] as const;
  };
  const foot = (s: number) => {
    if (land) return [0, 0, 0] as const;
    const lift = drop ? .20 - .14 * release + s * .04 : .22 + s * .13 * swing;
    return [0, lift * scale, (drop ? .11 * s : .16 - .06 * s * swing) * scale, 0, lift * .68] as const;
  };
  const bend = land ? .18 + .47 * load : drop ? .04 - .15 * release : .16;
  const grip = land ? .30 - .25 * load : drop ? .23 - .19 * release : .21;
  return {
    torso: [bend, .08 * swing, .045 * swing], head: [-.53 * bend + (drop ? .24 : 0), 0, -.035 * swing],
    left: arm(1), right: arm(-1), feet: { l: foot(1), r: foot(-1) },
    knees: { l: [.16, 0, 1], r: [-.16, 0, 1] },
    toes: { l: land ? 0 : .10 * swing, r: land ? 0 : -.10 * swing },
    wrists: { l: [.14 + .05 * wave, 0, .07], r: [.14 - .05 * wave, 0, -.07] },
    fingerCurls: { l: curls(grip + .025 * wave), r: curls(grip - .025 * wave) },
  };
}

export function parkourClips(scale: number): Emote[] {
  const build = (name: ParkourClip, duration: number, pose: (p: number) => Pose, loop = false): Emote => ({
    name, id: "hub-" + name, duration,
    keys: Array.from({ length: 17 }, (_, i) => [i / 16, pose(loop && i === 16 ? 0 : i / 16)] as const),
  });
  const result: Emote[] = [];
  for (const kind of ["wall_run", "wall_kick", "ledge_leap"] as const) {
    const ticks = kind === "wall_run" ? 30 : kind === "wall_kick" ? 19 : 28;
    for (const side of [1, -1]) result.push(build(pairs[kind][side === 1 ? 0 : 1],
      ticks / 60, p => airborne(kind, side, p, scale)));
  }
  for (const [name, duration, loop] of [["wallHold", 1.85, true], ["downClimb", 1.55, true],
    ["releaseGrip", .32, false], ["heavyLand", .36, false]] as const) {
    result.push(build(name, duration, p => vertical(name, p, scale), loop));
  }
  return result;
}

/** Phase follows resolved displacement. Never advance a wall cycle while
 * blocked or infer an airborne move from input. Keep outgoing clocks still
 * during their fade instead of rewinding a departing clip. */
export function createParkourPlayback() {
  let y = 0, wasGrip = false, wasLeap = false, last: ParkourClip | undefined;
  const frame = { phase: 0, air: 0, drop: Infinity, vertical: false, hold: false, descending: false };
  function reset() {
    wasGrip = wasLeap = frame.vertical = frame.hold = frame.descending = false;
    frame.phase = frame.air = 0;
    last = undefined;
    frame.drop = Infinity;
  }
  return { reset, sample(actor: HubMotionActor, dt: number, continuous: boolean, free: boolean) {
    if (!continuous) reset();
    const next = actor.feet?.[1] ?? y;
    const dy = next - y;
    if (free && actor.parkour) {
      const key = airAction(actor.parkour);
      const p = actor.parkour.progress;
      frame.air = last === key ? MathUtils.damp(frame.air, p, 32, dt) : p;
      last = key;
    } else last = undefined;
    if (!free || actor.parkour) frame.drop = Infinity;
    else if ((wasGrip || wasLeap) && (actor.vertical_speed ?? 0) <= 0) frame.drop = 0;
    else frame.drop += dt;
    frame.vertical = !!actor.feet && actor.climbing === true && actor.climb_mode === "ascending" &&
      Math.abs(actor.climb_shift ?? 0) <= .06;
    frame.descending = false;
    if (frame.vertical && wasGrip && Math.abs(dy) < .25) {
      frame.phase = (frame.phase + Math.abs(dy) / 1.26) % 1;
      frame.descending = dy < -.04 * dt;
    }
    frame.hold = frame.vertical && (!wasGrip || Math.abs(dy) <= .04 * dt);
    wasGrip = actor.climbing === true && !actor.dead;
    wasLeap = actor.parkour?.kind === "ledge_leap";
    y = next;
    return frame;
  } };
}
