import { MathUtils } from "three";
import type { Emote } from "../characters/garageEmotes";
import type { PartnerContact } from "./hubGreetings";

const hand = { rightPalm: [[0, .08, 1], [1, 0, 0]], rightHand: [-.45, -.36, .79],
  fingers: [null, "cup"], torso: [.16, .25, -.035], head: [-.11, -.18, .02], face: [.61, .18] } as const;
const raised = { rightPalm: [[0, 1, 0], [0, 0, 1]], rightHand: [-.61, .21, .81],
  fingers: [null, "open"], torso: [.13, .24, 0], head: [-.21, -.16, .04], face: [.85, .33] } as const;

const bump = { fingers: [null, "fist"], rightPalm: [[0, .10, 1], [0, -1, .10]],
  rightHand: [-.68, -.29, .76], torso: [.095, .18, -.022], head: [-.04, -.11, .02],
  face: [.78, .34] } as const;
const BUMP_SECONDS = 1.6;

// Separate from the solo Wardrobe clips. The hand solver owns the wrist
// between the approach and release, with the shoulder and fingers keyed here.
export const GREETING_CLIPS: readonly Emote[] = [
  { id: "hub-handshake", name: "handshake", duration: 2.1, keys: [
    [0, {}], [.12, { rightHand: [-1, -.6, .57], head: [.1, 0, .02], face: [.42, .21] }],
    [.31, { ...hand, fingers: [null, "open"] }], [.39, hand],
    [.50, { ...hand, head: [.03, -.13, .01], torso: [.2, .27, -.04] }],
    [.62, hand], [.71, { ...hand, fingers: [null, "open"] }],
    [.87, { rightHand: [-1, -.62, .58], head: [.08, .02, 0], face: [.5, .2] }], [1, {}],
  ] },
  { id: "hub-highFive", name: "highFive", duration: 1.5, keys: [
    [0, {}], [.16, { rightHand: [-1.13, -.16, .49], torso: [-.06, -.1, 0], face: [.4, .4] }],
    [.30, { ...raised, torso: [-.05, .02, 0], rightHand: [-.88, .51, .57] }],
    [.46, raised], [.53, raised],
    [.67, { ...raised, rightHand: [-.89, .44, .55], torso: [-.045, .1, 0] }],
    [.81, { rightHand: [-1.03, -.12, .55], fingers: [null, "fist"], head: [.1, 0, .07], face: [.75, .2] }],
    [1, {}],
  ] },
  { id: "hub-fistBump", name: "fistBump", duration: BUMP_SECONDS, keys: [
    [0, {}],
    [.14, { rightHand: [-1.23, -.72, .32], rightPalm: [[0, -.58, .81], [.67, -.52, -.37]],
      head: [.065, -.04, .01], fingers: [null, "cup"] }],
    [.25, { ...bump, rightHand: [-.94, -.26, .56], torso: [.03, .05, -.015] }],
    [.43, bump],
    [.50, { ...bump, head: [.05, -.105, .01], torso: [.12, .20, -.02] }],
    [.58, bump],
    [.70, { ...bump, rightHand: [-.97, -.31, .56], torso: [.04, .075, -.01] }],
    [.85, { rightHand: [-1.23, -.72, .32], rightPalm: [[0, -.58, .81], [.67, -.52, -.37]],
      fingers: [null, "cup"], head: [-.015, -.035, 0] }],
    [1, {}],
  ] },
];

/** Fill between 20 Hz snapshots without advancing a frozen connection.
 * Cancellation has priority over interpolation. */
export function createGreetingClock() {
  let current: PartnerContact | undefined, phase = 0;
  return (frame: PartnerContact | undefined, dt: number) => {
    if (!frame) { current = undefined; return 0; }
    const restart = current?.kind !== frame.kind || frame.progress < current.progress;
    current = frame;
    const duration = frame.kind === "fist_bump" ? BUMP_SECONDS : frame.kind === "handshake" ? 2.1 : 1.5;
    // A late snapshot may advance several simulation ticks. Absorb the
    // correction across frames without replaying a contact or running ahead.
    const step = dt / duration;
    const advance = MathUtils.clamp(frame.progress - phase, step, 1.5 * step);
    phase = Math.min(.999, frame.progress + .06 / duration, restart ? frame.progress : phase + advance);
    return phase;
  };
}
