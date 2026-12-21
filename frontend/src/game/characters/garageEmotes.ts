import { personalityEmoteIds, type CharacterPersonality } from "./characterPersonality";
import { HANDS_BEHIND_BACK as behind, SELECTION_EMOTES } from "./selectionPoses";
import { fittedArmTarget, fittedElbowPole, fittedHandTarget, skirtArmTarget, skirtHandTarget } from "./animationFit";
import {
  AnimationClip, Bone, BooleanKeyframeTrack, Euler, LinearInterpolant, NumberKeyframeTrack, Quaternion, QuaternionLinearInterpolant, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack,
  type Object3D,
} from "three";
import { easeGestureTurns } from "./gestureTiming";
import { driverEyeFit, driverFaceTargets } from "./driverFaceRig";
import { availableVictoryEmotes } from "./victoryEmotes";
import { availablePlayfulEmotes } from "./playfulEmotes";
import { availableShyEmotes, QUIET_THANK_YOU } from "./shyEmotes";
import { availableTsundereEmotes } from "./tsundereEmotes";
import { availableExpressionEmotes } from "./expressionEmotes";
import { availableRoadsideEmotes } from "./roadsideEmotes";
import { availableRivalryEmotes } from "./rivalryEmotes";
import { availablePitCrewEmotes } from "./pitCrewEmotes";
import { availableAfterHoursEmotes } from "./afterHoursEmotes";
import { availableShowroomEmotes } from "./showroomEmotes";
import { availableElegantEmotes } from "./elegantEmotes";
import { availablePerformerEmotes } from "./performerEmotes";
import { availableStoicEmotes } from "./stoicEmotes";
import { availableExplorerEmotes } from "./explorerEmotes";
import { TECH_EMOTES } from "./techEmotes";
import { availableWorkshopEmotes } from "./workshopEmotes";
import { availableStarterEmotes } from "./starterEmotes";
import { STARTER_COMEDY_EMOTES } from "./starterComedyEmotes";
import { availableRaceReactions } from "./raceReactionEmotes";
import { EMOTE_PROP_GRIPS, type EmoteProp, type EmotePropModel } from "./emoteProps";
import { WALK_EMOTES } from "./walkingEmotes";

export type XYZ = readonly [number, number, number];
type Arm = readonly [upper: XYZ, lower: XYZ];
type HandShape = "fist" | "peace" | "heart" | "open" | "paw" | "cup" | "point" | "three" | "finger-heart" | "finger-gun" | "thumb-up" | "pinch" | "frame" | "shaka" | "pole-grip";
/** Curl strength from 0 (fully released) to 1 (firmly curled), independent
 * for thumb, index, middle, ring and pinky. Uses the rig's 3-bone chains.
 */
export type FingerCurls = readonly [thumb: number, index: number, middle: number, ring: number, pinky: number];
export type Palm = readonly [fingerDirection: XYZ, normal: XYZ];
type HandOptions = { elbowPole?: XYZ; behindBack?: boolean; articulated?: boolean; contact?: Vector3; tuckElbow?: boolean };
// Offsets from the resting ankle in stage meters, with optional toe yaw.
type Foot = readonly [across: number, lift: number, forward: number, pivot?: number, pitch?: number];
type Pose = {
  /** Opt-in body gait rotation; legacy emotes keep their original track set. */
  pelvis?: XYZ;
  torso?: XYZ;
  head?: XYZ;
  left?: Arm;
  right?: Arm;
  leftHand?: XYZ;
  rightHand?: XYZ;
  leftPalm?: Palm;
  rightPalm?: Palm;
  skirtClearanceWithPalm?: boolean;
  rightAtLips?: boolean;
  /** Right index contact relative to the resting head, in model-space metres. */
  rightAtHair?: XYZ;
  joinIndexTips?: boolean;
  /** Separation in metres between the two index pads for a pointing gesture. */
  indexPadGap?: number;
  fingers?: readonly [HandShape | null, HandShape | null];
  wristLeft?: number;
  wrist?: number;
  /** Optional full 3-axis hand/wrist rotations. Legacy wrist roll is retained. */
  wrists?: { l?: XYZ; r?: XYZ };
  /** Independent digit curls, layered over existing hand-shape presets. */
  fingerCurls?: { l?: FingerCurls; r?: FingerCurls };
  turn?: number;
  rise?: number;
  sway?: number;
  travel?: number;
  /** Signed multiplier of the distance between the resting ankles; negative crosses them. */
  stance?: number;
  feet?: { l?: Foot; r?: Foot };
  knees?: { l?: XYZ; r?: XYZ };
  footFacing?: { l?: XYZ; r?: XYZ };
  /** Model-space toe bend at the authored ball joints, relative to rest. */
  toes?: { l?: number; r?: number };
  elbows?: { l?: XYZ; r?: XYZ };
  elbowsBack?: boolean;
  face?: readonly [smile: number, brow: number];
  blink?: number;
  /** Independent eyelid closure, character left then right. 0 is open, 1 is closed. */
  lids?: readonly [left: number, right: number];
  wetEyes?: number;
  // Prop coordinates are meters from the shoulder midpoint or the head.
  prop?: { offset: XYZ; angles?: XYZ; fold?: number; show?: number; atHead?: true | "lips" | "eyes"; grip?: boolean; ripple?: number };
  thumbs?: readonly [left: number, right: number];
};
export type Emote = { plantFeet?: boolean; id: string; name: string; duration: number; thumbnail?: "face"; prop?: EmoteProp; keys: readonly (readonly [time: number, pose: Pose])[] };

// Arm targets are model-space directions. Positive Z is forward. The same
// poses are retargeted to the imported skeleton and the built-in driver rigs.

const releaseBehind = { leftHand: [1.25, -.87, -.34], rightHand: [-1.25, -.87, -.34], elbowsBack: true } as const;
const faceCar = { turn: 1.77, rise: -.027, feet: { l: [.025, 0, .015, 1.66], r: [-.018, 0, -.028, 1.82] } } as const;
const startPivot = { turn: .62, rise: -.018, feet: { l: [.015, .038, .024, .96] } } as const;
const finishPivot = { turn: 1.31, rise: -.025, feet: { l: faceCar.feet.l, r: [-.01, .045, -.022, 1.18] } } as const;
const claspLeft: Arm = [[1, -4, 1.2], [-2.4, 1.3, 3.5]];
const claspRight: Arm = [[-1, -4, 1.2], [2.4, 1.3, 3.5]];
const wave: Arm = [[-1, -.55, .28], [-.24, 1, .28]];

export const EMOTE_GROUPS = [
  "Garage", "Victory", "Playful", "Shy", "Tsundere", "Expressions", "Roadside", "Rivalry", "Pit Crew",
  "After Hours", "Showroom", "Elegant", "Performer", "Stoic", "Explorer", "Tech", "Workshop", "Starter", "Starter Comedy", "Race Reactions",
] as const;
export type EmoteGroup = typeof EMOTE_GROUPS[number];
const STANDING_GARAGE_IDS = ["035", "002", "005", "009", "010"];
export const AUTOMATIC_GARAGE_EMOTE_IDS = [...STANDING_GARAGE_IDS, ...SELECTION_EMOTES.map(emote => emote.id)];
export const GARAGE_REST_SECONDS = 2.35;

export function automaticGarageEmoteIds(bag: boolean) {
  return bag ? [...STANDING_GARAGE_IDS, ...BAG_EMOTES.map(emote => emote.id)] : AUTOMATIC_GARAGE_EMOTE_IDS;
}
const BEST_EMOTE_IDS = ["035", "090", "072", "051", "018", "094", "095", "100"];
const GARAGE_PICK_IDS = ["005", "010", "002", "003", "009", "035", "090", "092", "093"];

export function garageBreathing(bag = false): Emote {
  return { id: "001", name: "Relaxed breathing", duration: 9.8, keys: [
    [0, {}],
    [.14, { torso: [-.025, -.016, .015], head: [-.019, -.074, .027],
      rightHand: [-1.38, -.79, .31], fingers: [null, "cup"], face: [.16, .1] }],
    [.31, { torso: [.014, -.033, .025], head: [.052, -.15, .045],
      rightHand: [-1.23, -.7, .45], fingers: [null, "cup"], face: [.27, .15] }],
    [.48, { torso: [-.018, .011, -.012], head: [-.012, .024, .011],
      rightHand: [-1.41, -.82, .28], face: [.21, .12] }],
    [.66, { torso: [.027, .039, -.022], head: [.056, .135, -.036],
      ...(bag ? { rightHand: [-1.29, -.74, .37], fingers: [null, "cup"] }
        : { leftHand: [1.26, -.72, .43], fingers: ["cup", null] }), face: [.18, .11] }],
    [.84, { torso: [-.014, .023, -.013], head: [-.025, .06, -.018],
      ...(bag ? { rightHand: [-1.42, -.83, .3] } : { leftHand: [1.4, -.83, .28] }), face: [.23, .08] }],
    [1, {}],
  ] };
}

export const LOOK_AWAY_EMOTE = {
  id: "look-away", name: "Look away", duration: 4.6, keys: [
    [.18, { head: [.02, -.28, .025], torso: [.01, -.025, 0] }],
    [.36, { head: [.04, -.64, .035], torso: [.015, -.09, -.015], face: [.21, .08] }],
    [.65, { head: [.07, -.59, .025], torso: [.015, -.08, -.01], face: [.21, .08] }],
    [.82, { head: [.02, -.22, 0], torso: [.01, -.035, 0] }],
  ],
} as const satisfies Emote;

export const GARAGE_EMOTES = [
  garageBreathing(),
  { id: "002", name: "Comfortable weight shift", duration: 2.7, keys: [
    [.23, { sway: -.043, rise: -.023, feet: { l: [.025, .035, .032] }, torso: [.018, -.07, .08] }],
    [.39, { sway: .068, rise: -.038, feet: { l: [.065, 0, .065, .16] }, torso: [.018, -.07, .115], head: [0, .06, -.072] }],
    [.64, { sway: .081, rise: -.037, feet: { l: [.065, 0, .065, .16] }, torso: [.02, -.04, .09], head: [-.02, .04, -.055] }],
    [.83, { sway: -.027, rise: -.018, feet: { l: [.027, .031, .025, .08] }, torso: [0, .03, -.035] }],
  ] },
  { id: "003", name: "Curious head tilt", duration: 2.6, keys: [
    [.26, { sway: .034, rise: -.021, torso: [.045, -.08, .025], head: [-.08, .1, -.2], face: [.24, .9] }],
    [.55, { sway: .044, rise: -.024, torso: [.045, -.05, .025], head: [-.06, .13, -.17], face: [.28, .65] }],
    [.79, { head: [.02, -.25, -.04] }],
  ] },
  { id: "004", name: "Hands behind back", duration: 3.2, keys: [
    [.16, { ...releaseBehind, sway: -.025, rise: -.019, feet: { l: [.015, .032, -.035] } }],
    [.32, { ...behind, sway: -.041, rise: -.025, feet: { l: [.021, 0, -.064] }, torso: [-.035, 0, .04], head: [.04, -.12, 0] }],
    [.62, { ...behind, sway: .021, rise: -.033, feet: { l: [.021, 0, -.064] }, torso: [-.025, .065, -.045], head: [.025, .1, .03], face: [.45, .2] }],
    [.77, { ...behind, sway: -.029, rise: -.021, feet: { l: [.021, 0, -.064] }, torso: [0, .04, 0] }],
    [.9, { ...releaseBehind, sway: -.02, rise: -.018, feet: { l: [.01, .026, -.031] } }],
  ] },
  { id: "005", name: "Admire the car", duration: 3.1, keys: [
    [.13, { ...startPivot, head: [.04, .31, 0] }],
    [.22, { ...finishPivot, torso: [.02, .09, 0], head: [.09, .34, 0] }],
    [.35, { ...faceCar, torso: [.045, 0, 0], head: [-.08, .03, -.03], face: [.55, .4] }],
    [.66, { ...faceCar, sway: .021, head: [.16, -.06, 0], face: [.6, .2] }],
    [.79, { ...finishPivot, head: [-.035, -.1, 0] }],
    [.9, startPivot],
  ] },
  { id: "006", name: "Inspect the wheel", duration: 3.2, keys: [
    [.13, { ...startPivot, head: [.1, .15, 0] }],
    [.25, { ...finishPivot, head: [.15, .1, 0] }],
    [.47, { ...faceCar, rise: -.034, sway: .029, torso: [.2, .12, 0], head: [.26, .13, -.045], face: [0, -.55] }],
    [.67, { ...faceCar, rise: -.032, sway: .024, torso: [.16, .08, 0], head: [.2, -.03, .03], face: [.15, -.4] }],
    [.8, { ...finishPivot, torso: [.07, 0, 0], head: [.08, 0, 0] }],
    [.91, startPivot],
  ] },
  { id: "007", name: "Tiny happy bounce", duration: 2.35, keys: [
    [.23, { torso: [.09, 0, 0], left: claspLeft, right: claspRight, rise: -.034 }],
    [.35, { torso: [-.08, 0, -.04], left: claspLeft, right: claspRight, rise: .031, feet: { l: [0, .037, 0], r: [0, .035, 0] }, face: [.95, .7] }],
    [.47, { torso: [.075, 0, .035], left: claspLeft, right: claspRight, rise: -.04 }],
    [.59, { torso: [-.06, 0, .035], left: claspLeft, right: claspRight, rise: .023, feet: { l: [0, .026, 0], r: [0, .024, 0] }, face: [.95, .5] }],
    [.74, { head: [.065, -.08, .04], left: claspLeft, right: claspRight, face: [.6, .25] }],
  ] },
  { id: "008", name: "Shoulder stretch", duration: 3.1, keys: [
    [.22, { torso: [-.065, .1, .035], head: [.04, -.06, 0], right: [[-1, -3, 2], [2, 1.5, 1.8]] }],
    [.46, { sway: .043, rise: -.031, torso: [-.08, .16, -.075], head: [.05, -.18, .04], right: [[1, -.5, 2], [3, 0, 1]], left: [[1, -2, 1], [-3, 2, 1]] }],
    [.72, { sway: .052, rise: -.026, torso: [-.05, .13, -.05], head: [.025, -.12, 0], right: [[1, -.6, 2], [3, -.2, 1]], left: [[1, -2, 1], [-3, 2, 1]] }],
  ] },
  { id: "009", name: "Straighten the outfit", duration: 2.8, keys: [
    [.24, { torso: [.055, 0, 0], head: [.19, 0, 0], left: claspLeft, right: claspRight }],
    [.43, { sway: -.036, rise: -.025, head: [.22, -.12, 0], left: [[1, -4, 1.2], [-2, .65, 3.5]], right: claspRight, face: [.12, -.3] }],
    [.62, { sway: .038, rise: -.024, head: [.2, .12, 0], left: [[1, -4, 1.2], [-2, -.25, 3.5]], right: [[-1, -4, 1.2], [2, .65, 3.5]], face: [.22, -.3] }],
    [.78, { head: [.12, 0, 0], right: [[-1, -4, 1.2], [2, -.25, 3.5]], face: [.38, .12] }],
  ] },
  { id: "010", name: "Friendly wave", duration: 2, keys: [
    [.22, { sway: -.027, rise: -.023, right: wave, head: [-.045, .1, .09], wrist: -.23, face: [.9, .55] }],
    [.35, { sway: -.042, rise: -.019, right: wave, head: [-.045, .1, .09], wrist: .28, face: [1, .45] }],
    [.46, { sway: -.045, rise: -.018, right: wave, head: [-.025, .08, .065], wrist: -.27, face: [1, .42] }],
    [.58, { sway: -.038, rise: -.022, right: wave, head: [-.025, .08, .065], wrist: .25, face: [.88, .32] }],
    [.7, { sway: -.027, rise: -.015, right: wave, head: [.025, .06, .04], wrist: -.15, face: [.7, .25] }],
  ] },
] satisfies readonly Emote[];

export const BAG_EMOTES = [
  { id: "bag-lift", name: "Lift the bag", duration: 2.7, keys: [
    [.25, { sway: -.026, rise: -.021, left: [[1.8, -3.2, .7], [1.1, .4, 1.7]], head: [.1, .18, -.03] }],
    [.53, { sway: -.041, rise: -.023, left: [[2, -3, .6], [.7, .9, 1.9]], head: [.12, .17, -.04], face: [.44, .26] }],
    [.73, { left: [[1.8, -3.2, .7], [.8, -.1, 1.7]], face: [.35, .12] }],
  ] },
  { id: "bag-check", name: "Check the bag", duration: 2.9, keys: [
    [.28, { sway: .025, rise: -.025, left: [[1.6, -3, .9], [.7, .15, 1.8]], torso: [.09, .14, -.03], head: [.18, .22, 0] }],
    [.62, { sway: .042, rise: -.026, left: [[1.6, -3, .9], [.7, .3, 1.8]], head: [.24, .17, -.08], face: [.05, -.35] }],
    [.78, { head: [.07, .1, .02], face: [.31, .2] }],
  ] },
] satisfies readonly Emote[];

export function compatibleGarageEmotes(id: string) {
  return ["001", "002", "003", "005", "010"].includes(id);
}

export function driverArm(root: Object3D, side: "l" | "r") {
  const shoulder = root.getObjectByName("upperarm_" + side);
  const elbow = root.getObjectByName("lowerarm_" + side);
  const hand = root.getObjectByName("hand_" + side);
  if (!shoulder || !elbow || !hand) return null;
  return { shoulder, elbow, hand };
}

/** Point a limb at a direction relative to the actor's unrotated model. */
export function aimDriverJoint(joint: Object3D, child: Object3D, direction: Vector3) {
  const from = child.getWorldPosition(new Vector3()).sub(joint.getWorldPosition(new Vector3())).normalize();
  const world = joint.getWorldQuaternion(new Quaternion());
  const parent = joint.parent!.getWorldQuaternion(new Quaternion()).invert();
  joint.quaternion.copy(parent.multiply(new Quaternion().setFromUnitVectors(from, direction.normalize())).multiply(world));
}

/** Correct free-hand bend in the measured forearm plane. A shortest-arc
 * correction preserves the authored roll and does not move the wrist. */
function softenWrist(arm: ReturnType<typeof driverArm>, middle?: Object3D) {
  if (!arm || !middle) return;
  const wrist = arm.hand.getWorldPosition(new Vector3());
  const forearm = wrist.clone().sub(arm.elbow.getWorldPosition(new Vector3())).normalize();
  const fingers = middle.getWorldPosition(new Vector3()).sub(wrist).normalize();
  if (!forearm.lengthSq() || !fingers.lengthSq()) return;
  const bend = forearm.angleTo(fingers);
  const onset = 54 * Math.PI / 180, range = 14 * Math.PI / 180;
  if (bend <= onset) return;
  const fitted = onset + range * Math.tanh((bend - onset) / range);
  const arc = new Quaternion().setFromUnitVectors(forearm, fingers);
  aimDriverJoint(arm.hand, middle, forearm.applyQuaternion(new Quaternion().slerp(arc, fitted / bend)));
}

export function alignJointNormal(joint: Object3D, axis: Vector3, localNormal: Vector3, target: Vector3) {
  const world = joint.getWorldQuaternion(new Quaternion());
  const current = localNormal.clone().applyQuaternion(world);
  current.addScaledVector(axis, -current.dot(axis)).normalize();
  target.addScaledVector(axis, -target.dot(axis)).normalize();
  const twist = Math.atan2(axis.dot(current.clone().cross(target)), current.dot(target));
  joint.rotateOnAxis(axis.clone().applyQuaternion(world.invert()), twist);
}

export function aimLimb(first: Object3D, second: Object3D, end: Object3D, goal: Vector3, pole: Vector3, hinge?: Vector3) {
  const start = first.getWorldPosition(new Vector3());
  const middle = second.getWorldPosition(new Vector3());
  const upper = start.distanceTo(middle);
  const lower = middle.distanceTo(end.getWorldPosition(new Vector3()));
  const direction = goal.sub(start);
  const distance = Math.max(Math.abs(upper - lower) + .0001, Math.min(upper + lower - .0001, direction.length()));
  direction.normalize();
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  pole.addScaledVector(direction, -pole.dot(direction)).normalize();
  const upperDirection = direction.clone().multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)));
  const lowerDirection = direction.multiplyScalar(distance).sub(upperDirection);
  aimDriverJoint(first, second, upperDirection.clone());
  if (hinge) {
    // Roll the upper arm so the forearm closes around its anatomical hinge.
    const axis = upperDirection.clone().normalize();
    alignJointNormal(first, axis, hinge, axis.clone().cross(lowerDirection));
  }
  aimDriverJoint(second, end, lowerDirection);
}

export function driverHand(root: Object3D, side: "l" | "r") {
  const bone = (name: string) => root.getObjectByName(`${name}_${side}`);
  const hand = bone("hand"), index = bone("index_01"), middle = bone("middle_01"), pinky = bone("pinky_01");
  if (!hand || !index || !middle || !pinky) return null;
  const across = index.getWorldPosition(new Vector3()).sub(pinky.getWorldPosition(new Vector3()));
  const palm = middle.getWorldPosition(new Vector3()).sub(hand.getWorldPosition(new Vector3()))
    .cross(across).normalize().multiplyScalar(side === "l" ? 1 : -1);
  const fingers = (["index", "middle", "ring", "pinky", "thumb"] as const).flatMap(name => {
    const chain = [1, 2, 3].map(segment => bone(`${name}_0${segment}`));
    return chain.flatMap((joint, segment) => {
      const adjacent = chain[segment + 1] ?? chain[segment - 1];
      if (!joint || !adjacent) return [];
      const axis = adjacent.getWorldPosition(new Vector3()).sub(joint.getWorldPosition(new Vector3()))
        .multiplyScalar(chain[segment + 1] ? 1 : -1).cross(palm).normalize()
        .applyQuaternion(joint.getWorldQuaternion(new Quaternion()).invert());
      return [{ joint, axis, name, segment }];
    });
  });
  const thumb = [bone("thumb_01"), bone("thumb_02"), bone("thumb_03")];
  const indexChain = [index, bone("index_02"), bone("index_03")];
  return {
    hand, middle, fingers, thumb: thumb.every((joint): joint is Object3D => !!joint) ? thumb : null,
    index: indexChain.every((joint): joint is Object3D => !!joint) ? indexChain : null,
    fingertip: bone("middle_03"),
    palm: palm.applyQuaternion(hand.getWorldQuaternion(new Quaternion()).invert()),
  };
}

export function buildEmoteClips(root: Object3D, emotes: readonly Emote[], props?: ReadonlyMap<EmoteProp, EmotePropModel>,
  mode: "playback" | "authored" = "playback") {
  const fitted = root.userData.fittedClothing === true;
  const skirtRoom = typeof root.userData.skirtHandRoom === "number" ? root.userData.skirtHandRoom : undefined;
  const torso = root.getObjectByName("spine_02");
  const pelvis = emotes.some(emote => emote.keys.some(([, pose]) => pose.pelvis)) ? root.getObjectByName("pelvis") : undefined;
  const toes = emotes.some(emote => emote.keys.some(([, pose]) => pose.toes))
    ? (["l", "r"] as const).flatMap(side => {
      const joint = root.getObjectByName(`ball_${side}`);
      return joint ? [{ side, joint }] : [];
    }) : [];
  const head = root.getObjectByName("head");
  const left = driverArm(root, "l");
  const right = driverArm(root, "r");
  const middleLeft = root.getObjectByName("middle_01_l"), middleRight = root.getObjectByName("middle_01_r");
  const legs = (["l", "r"] as const).flatMap(side => {
    const thigh = root.getObjectByName("thigh_" + side);
    const calf = root.getObjectByName("calf_" + side);
    const foot = root.getObjectByName("foot_" + side);
    if (!thigh || !calf || !foot) return [];
    return [{ side, thigh, calf, foot, anchor: root.worldToLocal(foot.getWorldPosition(new Vector3())),
      orientation: foot.getWorldQuaternion(new Quaternion()) }];
  });
  const stanceCenter = legs.length === 2 ? (legs[0].anchor.x + legs[1].anchor.x) * .5 : 0;
  const body = [root, pelvis, torso, head, left?.shoulder, left?.elbow, left?.hand,
    right?.shoulder, right?.elbow, right?.hand, ...legs.flatMap(({ thigh, calf, foot }) => [thigh, calf, foot]), ...toes.map(toe => toe.joint)]
    .filter((joint): joint is Object3D => !!joint);
  const handRigs = emotes.some(emote => emote.prop || emote.keys.some(([, pose]) => pose.fingers || pose.fingerCurls || pose.leftPalm || pose.rightPalm))
    ? [driverHand(root, "l"), driverHand(root, "r")] : [];
  const joints = [...body, ...handRigs.flatMap(hand => hand?.fingers.map(finger => finger.joint) ?? [])];
  const rest = joints.map(joint => joint.quaternion.clone());
  const basePosition = root.position.clone();
  const modelRotation = root.getWorldQuaternion(new Quaternion());
  const modelMatrix = root.matrixWorld.clone();
  const inverseModelRotation = modelRotation.clone().invert();
  const nativeHeadphones = head && root.userData.rookFaceFit && emotes.some(emote => emote.prop === "headphones");
  const hasHeadProp = head && (nativeHeadphones || emotes.some(emote => emote.keys.some(([, pose]) => typeof pose.prop?.atHead === "string")));
  const inverseRestHead = hasHeadProp && inverseModelRotation.clone()
    .multiply(head.getWorldQuaternion(new Quaternion())).invert();
  // Rook's head joint is below the ears. The older model's headphone offset
  // otherwise puts the cups at his cheeks and the band in front of his hair.
  // Rebase only the worn portion; the existing lift/lower hand path is shared.
  const headphoneFit = nativeHeadphones && new Vector3(0,
    driverEyeFit(root).y - root.worldToLocal(head.getWorldPosition(new Vector3())).y - .012, -.078);
  const makeupAnchors = hasHeadProp && (() => {
    const stylized = root.name.endsWith("-stylized");
    const face = driverEyeFit(root);
    const restHead = root.worldToLocal(head.getWorldPosition(new Vector3()));
    return {
      lips: new Vector3(0, stylized ? 1.496 : face.lip, stylized ? .110 : face.z + .019).sub(restHead),
      eyes: new Vector3(0, (stylized ? 1.579 : face.y) + .006, (stylized ? .092 : face.z) + .010).sub(restHead),
    };
  })();
  let lipAnchor: Vector3 | undefined;
  if (head && emotes.some(emote => emote.keys.some(([, pose]) => pose.rightAtLips))) {
    const restHead = root.worldToLocal(head.getWorldPosition(new Vector3()));
    const face = root.userData.rookFaceFit ? driverEyeFit(root) : undefined;
    const lips = root.localToWorld(new Vector3(0, face?.lip ?? restHead.y - .014, face ? face.z + .019 : .105));
    lipAnchor = head.worldToLocal(lips);
  }
  const hairContact = head && emotes.some(emote => emote.keys.some(([, pose]) => pose.rightAtHair)) ? {
    headInModel: root.worldToLocal(head.getWorldPosition(new Vector3())),
    modelToHead: head.matrixWorld.clone().invert().multiply(modelMatrix),
  } : undefined;
  const lipClearance = new Vector3().setFromMatrixColumn(modelMatrix, 2).multiplyScalar(.026);
  const up = new Vector3(0, 1, 0);
  const across = new Vector3(1, 0, 0);
  const faceTargets = (["smile", "brow"] as const).map(shape => driverFaceTargets(root, shape));
  const blinkTargets = emotes.some(emote => emote.keys.some(([, pose]) => pose.blink !== undefined)) ? driverFaceTargets(root, "blink") : [];
  const lidTargets = emotes.some(emote => emote.keys.some(([, pose]) => pose.lids))
    ? [driverFaceTargets(root, "blinkLeft"), driverFaceTargets(root, "blinkRight")] : [];
  const tears = root.getObjectByName("villager-tearline");
  const tilt = (joint: Object3D | undefined, angles: XYZ | undefined) => {
    if (!joint || !angles) return;
    // Imported bones and the procedural rig have different local axes.
    const parent = joint.parent!.getWorldQuaternion(new Quaternion());
    const rotation = modelRotation.clone().multiply(new Quaternion().setFromEuler(new Euler(...angles))).multiply(inverseModelRotation);
    joint.quaternion.premultiply(parent.clone().invert().multiply(rotation).multiply(parent));
  };
  const arms = (limb: ReturnType<typeof driverArm>, target: Arm | undefined) => {
    if (!limb || !target) return;
    aimDriverJoint(limb.shoulder, limb.elbow, new Vector3(...target[0]).applyQuaternion(modelRotation));
    aimDriverJoint(limb.elbow, limb.hand, new Vector3(...target[1]).applyQuaternion(modelRotation));
  };
  const hands = (limb: ReturnType<typeof driverArm>, opposite: ReturnType<typeof driverArm>, target: XYZ | undefined,
    side: number, { behindBack, articulated, contact, tuckElbow, elbowPole }: HandOptions = {}) => {
    if (!limb || !opposite || (!target && !contact)) return;
    const shoulder = limb.shoulder.getWorldPosition(new Vector3());
    const other = opposite.shoulder.getWorldPosition(new Vector3());
    const elbow = limb.elbow.getWorldPosition(new Vector3());
    const wrist = limb.hand.getWorldPosition(new Vector3());
    const reach = shoulder.distanceTo(elbow) + elbow.distanceTo(wrist);
    // Resolve the wrists against a shared shoulder frame so contact poses fit
    // the different arm lengths on the imported rigs and the built-in rig.
    const goal = contact ?? new Vector3(target![0] * shoulder.distanceTo(other) * .5, target![1] * reach, target![2] * reach)
      .applyQuaternion(modelRotation).add(shoulder.clone().lerp(other, .5));
    const pole = new Vector3(...(elbowPole ?? (tuckElbow && target && !behindBack && !articulated && !contact
      ? fittedElbowPole(target, side) : [side, -.8, behindBack ? -.57 : -.14]))).applyQuaternion(modelRotation);
    // The imported Villager elbows flex around local -Z on both mirrored bones.
    const hinge = !behindBack && !articulated ? undefined : limb.shoulder instanceof Bone ? new Vector3(0, 0, -1)
      : elbow.clone().sub(shoulder).cross(wrist.sub(elbow)).normalize()
        .applyQuaternion(limb.shoulder.getWorldQuaternion(new Quaternion()).invert());
    aimLimb(limb.shoulder, limb.elbow, limb.hand, goal, pole, hinge);
  };
  const orientPalm = (rig: ReturnType<typeof driverHand> | undefined, target: Palm | undefined,
    rotation = modelRotation, elbow?: Object3D) => {
    if (!rig || !target) return;
    const [fingers, normal] = target;
    const direction = new Vector3(...fingers).applyQuaternion(rotation).normalize();
    if (elbow) {
      const forearm = rig.hand.getWorldPosition(new Vector3()).sub(elbow.getWorldPosition(new Vector3())).normalize();
      const angle = forearm.angleTo(direction);
      const limit = Math.PI * .4;
      if (angle > limit) {
        const bend = new Quaternion().setFromUnitVectors(forearm, direction);
        direction.copy(forearm).applyQuaternion(new Quaternion().slerp(bend, limit / angle));
      }
    }
    aimDriverJoint(rig.hand, rig.middle, direction.clone());
    alignJointNormal(rig.hand, direction, rig.palm, new Vector3(...normal).applyQuaternion(rotation));
  };

  const clips = emotes.map(emote => {
    const keys: Emote["keys"] = [
      ...(emote.keys[0]?.[0] === 0 ? [] : [[0, {}] as const]),
      ...emote.keys,
      ...(emote.keys.at(-1)?.[0] === 1 ? [] : [[1, {}] as const]),
    ];
    const grips = emote.prop && EMOTE_PROP_GRIPS[emote.prop];
    const prop = emote.prop && props?.get(emote.prop);
    const tuckElbow = fitted && !emote.prop;
    const animated = grips || keys.some(([, pose]) => pose.fingers || pose.fingerCurls) ? joints : body;
    const independentLids = keys.some(([, pose]) => pose.lids);
    const times = keys.map(([time]) => time * emote.duration);
    const rotations = animated.map((): number[] => []);
    const positions: number[] = [];
    const propPositions: number[] = [], propRotations: number[] = [], propScales: number[] = [], panelRotations: number[][] = [[], []];
    const firstPropPose = keys.find(([, pose]) => pose.prop)?.[1].prop;
    let lastPropPose = firstPropPose;
    for (const [, pose] of keys) {
      joints.forEach((joint, index) => joint.quaternion.copy(rest[index]));
      root.position.copy(basePosition);
      tilt(pelvis, pose.pelvis);
      tilt(torso, pose.torso);
      tilt(head, pose.head);
      const freeHands = skirtRoom !== undefined && !emote.prop && !pose.joinIndexTips && !pose.elbowsBack;
      const leftArm = fitted ? fittedArmTarget(pose.left) : pose.left;
      const rightArm = fitted ? fittedArmTarget(pose.right) : pose.right;
      // Imported palms describe wrist orientation, so a lowered free arm can still open for the skirt.
      arms(left, freeHands && (!pose.leftPalm || pose.skirtClearanceWithPalm) ? skirtArmTarget(leftArm, skirtRoom) : leftArm);
      arms(right, freeHands && (!pose.rightPalm || pose.skirtClearanceWithPalm) && !pose.rightAtLips
        ? skirtArmTarget(rightArm, skirtRoom) : rightArm);
      const tuckPoseElbow = tuckElbow && !pose.joinIndexTips;
      let leftHand = fitted ? fittedHandTarget(pose.leftHand) : pose.leftHand;
      let rightHand = fitted ? fittedHandTarget(pose.rightHand) : pose.rightHand;
      if (freeHands) {
        if (!pose.leftPalm) leftHand = skirtHandTarget(leftHand, skirtRoom);
        if (!pose.rightPalm && !pose.rightAtLips) rightHand = skirtHandTarget(rightHand, skirtRoom);
      }
      hands(left, right, leftHand, 1,
        { elbowPole: pose.elbows?.l, behindBack: pose.elbowsBack, articulated: !!pose.leftPalm, tuckElbow: tuckPoseElbow });
      hands(right, left, rightHand, -1,
        { elbowPole: pose.elbows?.r, behindBack: pose.elbowsBack, articulated: !!pose.rightPalm, tuckElbow: tuckPoseElbow && !pose.rightAtLips });
      orientPalm(handRigs[0], pose.leftPalm);
      orientPalm(handRigs[1], pose.rightPalm);
      // Solve the wrists against the prop frame so the same hand grips fit
      // the two Villager rigs and the fallback actor.
      lastPropPose = pose.prop ?? lastPropPose;
      const propPose = pose.prop ?? (prop ? lastPropPose : undefined);
      if (propPose && grips && left && right) {
        const anchor = propPose.atHead && head ? head.getWorldPosition(new Vector3())
          : left.shoulder.getWorldPosition(new Vector3()).lerp(right.shoulder.getWorldPosition(new Vector3()), .5);
        const offset = new Vector3(...propPose.offset);
        const facialTarget = typeof propPose.atHead === "string" ? propPose.atHead : undefined;
        const fittingHeadphones = emote.prop === "headphones" && propPose.atHead && headphoneFit;
        const headFrame = (facialTarget || fittingHeadphones) && head && inverseRestHead
          ? inverseModelRotation.clone().multiply(head.getWorldQuaternion(new Quaternion())).multiply(inverseRestHead) : undefined;
        if (facialTarget && headFrame && makeupAnchors) {
          offset.add(makeupAnchors[facialTarget]).applyQuaternion(headFrame);
        } else if (fittingHeadphones && headFrame) {
          offset.add(fittingHeadphones).applyQuaternion(headFrame);
        }
        const origin = root.worldToLocal(anchor).add(offset);
        const [pitch, yaw, roll] = propPose.angles ?? [0, 0, 0];
        const orientation = new Quaternion().setFromEuler(new Euler(pitch, yaw, roll));
        if (headFrame) orientation.premultiply(headFrame);
        // Fingers roll around the paper's edges as it turns between the palms.
        const palmRotation = modelRotation.clone().multiply(emote.prop === "map"
          ? new Quaternion().setFromEuler(new Euler(Math.max(-.3, Math.min(.25, pitch)), yaw, roll)) : orientation);
        const fold = propPose.fold ?? 0;
        if (prop) {
          const scale = pose.prop ? (pose.prop.show ?? 1) : 0;
          propPositions.push(...origin.toArray());
          propRotations.push(...orientation.toArray());
          propScales.push(scale, scale, scale);
        }
        grips.forEach((grip, side) => {
          // Hold the left map panel still while the opposite leaf opens outward.
          const angle = emote.prop === "map" && side === 0 ? 0 : fold;
          const hinge = new Quaternion().setFromAxisAngle(up, angle);
          if (prop?.panels.length) panelRotations[side].push(...hinge.toArray());
          if (!grip || !pose.prop || pose.prop.grip === false) return;
          const gripHinge = emote.prop === "map" ? hinge : new Quaternion();
          const wrist = new Vector3(...grip.wrist).applyQuaternion(gripHinge).applyQuaternion(orientation).add(origin);
          const [arm, other, sign] = side === 0 ? [left, right, 1] : [right, left, -1];
          hands(arm, other, undefined, sign, { articulated: true, contact: root.localToWorld(wrist) });
          orientPalm(handRigs[side], grip.palm, palmRotation.clone().multiply(gripHinge), arm.elbow);
        });
      }
      tilt(left?.hand, pose.wrists?.l ?? (pose.wristLeft === undefined ? undefined : [0, 0, pose.wristLeft]));
      tilt(right?.hand, pose.wrists?.r ?? (pose.wrist === undefined ? undefined : [0, 0, pose.wrist]));
      // Keep contact solvers in charge of props, face touches and joined hands.
      if (mode === "playback" && !pose.joinIndexTips && !pose.fingers?.includes("heart")) {
        if (!(pose.prop && pose.prop.grip !== false && grips?.[0]) &&
            (pose.leftPalm || pose.wrists?.l || pose.wristLeft !== undefined)) softenWrist(left, middleLeft);
        if (!(pose.prop && pose.prop.grip !== false && grips?.[1]) && !pose.rightAtLips && !pose.rightAtHair &&
            (pose.rightPalm || pose.wrists?.r || pose.wrist !== undefined)) softenWrist(right, middleRight);
      }
      const propFingers: Pose["fingers"] = pose.prop && pose.prop.grip !== false && grips
        ? [grips[0] ? "cup" : null, grips[1] ? (emote.prop === "flag" ? "pole-grip" : "cup") : null] : undefined;
      const shapes = pose.fingers ?? propFingers;
      ([0, 1] as const).forEach(side => {
        const shape = shapes?.[side];
        const independent = side === 0 ? pose.fingerCurls?.l : pose.fingerCurls?.r;
        if (!shape && !independent) return;
        const rig = handRigs[side];
        if (!rig) return;
        // A per-digit curl without a named gesture still has a neutral
        // reference. Never pass null/undefined to the shape comparisons.
        const baseShape = shape ?? "open";
        for (const { joint, axis, name, segment } of rig.fingers) {
          const extended = baseShape === "open" || (name === "index" && ["point", "peace", "three", "finger-gun", "frame"].includes(baseShape))
            || (name === "thumb" && ["finger-gun", "thumb-up", "frame", "shaka"].includes(baseShape))
            || (name === "middle" && (baseShape === "peace" || baseShape === "three")) || (name === "ring" && baseShape === "three")
            || (name === "pinky" && baseShape === "shaka");
          const curved = (shape === "heart" && (name === "index" || name === "thumb"))
            || ((shape === "finger-heart" || shape === "pinch") && name === "index");
          const bend = extended ? -.16 : curved ? .39 : shape === "paw" ? .66 : .96;
          const digit = name === "thumb" ? 0 : name === "index" ? 1 : name === "middle" ? 2 : name === "ring" ? 3 : 4;
          const strength = independent?.[digit];
          if (!shape && strength === undefined) continue;
          const curl = strength !== undefined
            ? Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 0)) * [.98, 1.22, .76][segment]
            : shape === "thumb-up" && name !== "thumb" ? [1.04, 1.34, .67][segment]
            : shape === "pole-grip" ? [.83, 1.29, .84][segment]
            : shape === "cup" ? [.49, .85, .51][segment]
            : bend * [1, .95, .57][segment];
          joint.rotateOnAxis(axis, name === "thumb" ? curl * .36 + (pose.thumbs?.[side] ?? (shape === "pole-grip" ? .22 : 0)) : curl);
        }
        // Shape-specific fingertip gestures remain intact; independent curls
        // affect only their own digits and never change wrist IK.
        if (!shape) return;
        if ((shape === "finger-heart" || shape === "pinch") && rig.thumb && rig.index) {
          const { thumb, index: [indexBase, middleIndex, endIndex] } = rig;
          const mid = middleIndex.getWorldPosition(new Vector3());
          const tip = endIndex.getWorldPosition(new Vector3());
          const palm = rig.palm.clone().applyQuaternion(rig.hand.getWorldQuaternion(new Quaternion()));
          const scale = rig.hand.getWorldScale(new Vector3()).x;
          const target = shape === "pinch" ? tip.clone().addScaledVector(palm, .006 * scale) : mid.lerp(tip, .7).addScaledVector(palm, .01 * scale);
          aimLimb(thumb[0], thumb[1], thumb[2], target, palm);
          if (shape === "pinch") {
            // Flex the index toward the thumb after accounting for its reach.
            const contact = thumb[2].getWorldPosition(new Vector3()).lerp(tip, .17);
            const arc = mid.sub(indexBase.getWorldPosition(new Vector3()));
            aimLimb(indexBase, middleIndex, endIndex, contact, arc);
          }
        }
        if ((shape === "thumb-up" || shape === "finger-gun" || shape === "frame" || shape === "shaka") && rig.thumb) {
          const [base, middle, tip] = rig.thumb;
          const inward = side === 0 ? -1 : 1;
          const direction = (shape === "shaka" ? new Vector3(inward, .62, .15)
            : shape === "frame" ? new Vector3(inward, .19, .09) : new Vector3(inward * .13, 1, .08)).applyQuaternion(modelRotation);
          aimDriverJoint(base, middle, direction.clone());
          aimDriverJoint(middle, tip, direction);
        }
      });
      const [leftRig, rightRig] = handRigs;
      if (pose.fingers?.[0] === "heart" && pose.fingers[1] === "heart" && leftRig?.thumb && rightRig?.thumb) {
        const meeting = leftRig.thumb[2].getWorldPosition(new Vector3()).lerp(rightRig.thumb[2].getWorldPosition(new Vector3()), .5);
        for (const rig of [leftRig, rightRig]) {
          const [base, middle, end] = rig.thumb!;
          aimLimb(base, middle, end, meeting.clone(), rig.palm.clone().applyQuaternion(rig.hand.getWorldQuaternion(new Quaternion())));
        }
        if (leftRig.index && rightRig.index) {
          const notch = leftRig.index[2].getWorldPosition(new Vector3())
            .lerp(rightRig.index[2].getWorldPosition(new Vector3()), .5)
            .addScaledVector(new Vector3().setFromMatrixColumn(modelMatrix, 1), -.021);
          for (const [side, [base, middle, tip]] of [leftRig.index, rightRig.index].entries()) {
            const curve = new Vector3(side === 0 ? .5 : -.5, 1, 0).applyQuaternion(modelRotation);
            aimLimb(base, middle, tip, notch.clone(), curve);
          }
        }
      }
      if (pose.joinIndexTips && left && right && leftRig?.index && rightRig?.index) {
        const leftTip = leftRig.index[2].getWorldPosition(new Vector3());
        const rightTip = rightRig.index[2].getWorldPosition(new Vector3());
        if (pose.indexPadGap !== undefined) {
          // The last joint is the base of the distal phalanx. Include its
          // length before solving each wrist, keeping the pads on their own
          // side of the midpoint even when the rig or actor yaw changes.
          const offset = new Vector3(pose.indexPadGap * .5, 0, 0).applyQuaternion(modelRotation);
          leftTip.lerp(leftRig.index[1].getWorldPosition(new Vector3()), -.60).sub(offset);
          rightTip.lerp(rightRig.index[1].getWorldPosition(new Vector3()), -.60).add(offset);
        }
        const meeting = leftTip.clone().lerp(rightTip, .5);
        // Bring the fingertips together while keeping the authored elbow arc.
        for (const [arm, rig, palm, tip] of [[left, leftRig, pose.leftPalm, leftTip], [right, rightRig, pose.rightPalm, rightTip]] as const) {
          const goal = arm.hand.getWorldPosition(new Vector3()).add(meeting).sub(tip);
          const pole = arm.elbow.getWorldPosition(new Vector3()).sub(arm.shoulder.getWorldPosition(new Vector3()));
          aimLimb(arm.shoulder, arm.elbow, arm.hand, goal, pole);
          orientPalm(rig, palm);
        }
      }
      if (pose.rightAtHair && head && hairContact && rightRig?.index) {
        const fingertip = rightRig.index[2].getWorldPosition(new Vector3());
        const offset = fingertip.sub(rightRig.hand.getWorldPosition(new Vector3()));
        const contact = new Vector3(...pose.rightAtHair).add(hairContact.headInModel).applyMatrix4(hairContact.modelToHead);
        const goal = head.localToWorld(contact).sub(offset);
        hands(right, left, undefined, -1, { articulated: true, contact: goal });
      }
      if (pose.rightAtLips && head && lipAnchor && rightRig?.fingertip) {
        // Offset the wrist by the posed finger length so the kiss meets the head
        // at the same point on both imported rigs.
        const tipOffset = rightRig.fingertip.getWorldPosition(new Vector3()).sub(rightRig.hand.getWorldPosition(new Vector3()));
        const goal = head.localToWorld(lipAnchor.clone()).add(lipClearance).sub(tipOffset);
        hands(right, left, undefined, -1, { articulated: true, contact: goal });
        orientPalm(rightRig, pose.rightPalm);
      }
      root.position.add(new Vector3(pose.sway ?? 0, pose.rise ?? 0, pose.travel ?? 0).applyQuaternion(rest[0]));
      if (pose.turn) root.rotateY(pose.turn);
      if (pose.rise || pose.sway || pose.travel || pose.turn || pose.feet || pose.stance !== undefined) for (const leg of legs) {
        const [sideOffset, lift, forward, pivot = 0, pitch = 0] = pose.feet?.[leg.side] ?? [0, 0, 0];
        const yaw = new Quaternion().setFromAxisAngle(up, pivot);
        const anchor = leg.anchor.clone();
        if (pose.stance !== undefined) anchor.x = stanceCenter + (anchor.x - stanceCenter) * pose.stance;
        const goal = anchor.applyQuaternion(yaw).add(new Vector3(sideOffset, lift, forward)).applyMatrix4(modelMatrix);
        const knee = new Vector3(...(pose.knees?.[leg.side] ?? [leg.side === "l" ? .16 : -.16, 0, 1]))
          .applyQuaternion(yaw).applyQuaternion(modelRotation);
        aimLimb(leg.thigh, leg.calf, leg.foot, goal, knee);
        // Counter the shin's rotation, then pitch only the swinging shoe.
        const facing = pose.footFacing?.[leg.side];
        const shoe = yaw.multiply(facing ? new Quaternion().setFromEuler(new Euler(...facing))
          : new Quaternion().setFromAxisAngle(across, pitch));
        leg.foot.quaternion.copy(leg.calf.getWorldQuaternion(new Quaternion()).invert()
          .multiply(modelRotation).multiply(shoe).multiply(inverseModelRotation).multiply(leg.orientation));
      }
      for (const toe of toes) tilt(toe.joint, [pose.toes?.[toe.side] ?? 0, 0, 0]);
      animated.forEach((joint, index) => rotations[index].push(...joint.quaternion.toArray()));
      positions.push(...root.position.toArray());
    }
    const clip = new AnimationClip(emote.id + " " + emote.name, emote.duration, [
      ...animated.map((joint, index) => new QuaternionKeyframeTrack(joint.uuid + ".quaternion", times, rotations[index])),
      new VectorKeyframeTrack(root.uuid + ".position", times, positions),
      ...faceTargets.flatMap((targets, channel) => targets.map(({ mesh, index }) =>
        new NumberKeyframeTrack(mesh.uuid + ".morphTargetInfluences[" + index + "]", times,
          keys.map(([, pose]) => pose.face?.[channel] ?? 0)))),
      ...(independentLids ? lidTargets.flatMap((targets, side) => targets.map(({ mesh, index }) =>
        new NumberKeyframeTrack(mesh.uuid + ".morphTargetInfluences[" + index + "]", times,
          keys.map(([, pose]) => pose.lids?.[side] ?? pose.blink ?? 0))))
        : keys.some(([, pose]) => pose.blink !== undefined) ? blinkTargets.map(({ mesh, index }) =>
        new NumberKeyframeTrack(mesh.uuid + ".morphTargetInfluences[" + index + "]", times, keys.map(([, pose]) => pose.blink ?? 0))) : []),
      ...(prop && propPositions.length === times.length * 3 ? [
        new VectorKeyframeTrack(prop.root.uuid + ".position", times, propPositions),
        new QuaternionKeyframeTrack(prop.root.uuid + ".quaternion", times, propRotations),
        new VectorKeyframeTrack(prop.root.uuid + ".scale", times, propScales),
        new BooleanKeyframeTrack(prop.root.uuid + ".visible", times, keys.map(([, pose]) => Boolean(pose.prop))),
        ...prop.panels.map((panel, side) => new QuaternionKeyframeTrack(panel.uuid + ".quaternion", times, panelRotations[side])),
        ...(prop.flagCloth ? [new NumberKeyframeTrack(prop.flagCloth.uuid + ".morphTargetInfluences[0]", times,
          keys.map(([, pose]) => pose.prop?.ripple ?? 0))] : []),
        ...(prop.flagGrip ? [new NumberKeyframeTrack(prop.flagGrip.uuid + ".position[x]", times,
          keys.map(([, pose]) => pose.prop && pose.prop.grip !== false ? 1 : 0))] : []),
      ] : []),
      ...(tears && keys.some(([, pose]) => pose.wetEyes) ? [new NumberKeyframeTrack(tears.uuid + ".material.opacity", times,
        keys.map(([, pose]) => pose.wetEyes ?? 0))] : []),
    ]);
    // Preserve the simulation clock for the hub and the user's own ease
    // settings and hold transitions in the sequence and emote editors.
    const ownsTiming = emote.id.startsWith("hub-") || emote.id === "pose-sequence" || emote.id === "created-emote";
    if (mode === "playback" && !ownsTiming) easeGestureTurns(clip, keys);
    // Interpolating four solved knee angles while translating the hips
    // sends the soles through the floor. Sample the actual eased root, then
    // bake only the six leg tracks. No solver runs during playback.
    if (emote.plantFeet && legs.length === 2) {
      const find = (joint: Object3D, property = "quaternion") =>
        clip.tracks.find(track => track.name === joint.uuid + "." + property)!;
      const position = find(root, "position"), rotation = find(root);
      const path = new LinearInterpolant(position.times, position.values, 3);
      const facing = new QuaternionLinearInterpolant(rotation.times, rotation.values, 4);
      const count = Math.ceil(emote.duration * 60);
      const clock = Float32Array.from({ length: count + 1 }, (_, i) => emote.duration * i / count);
      const pins = legs.map(({ thigh, calf, foot, anchor, orientation, side }) => ({
        thigh, calf, foot, orientation, goal: anchor.clone().applyMatrix4(modelMatrix),
        pole: new Vector3(side === "l" ? .16 : -.16, 0, 1).applyQuaternion(modelRotation),
        tracks: [thigh, calf, foot].map(joint => ({
          joint, bind: rest[joints.indexOf(joint)], track: find(joint), values: new Float32Array(clock.length * 4),
        })),
      }));
      for (let i = 0; i < clock.length; i++) {
        root.position.fromArray(path.evaluate(clock[i]));
        root.quaternion.fromArray(facing.evaluate(clock[i]));
        for (const pin of pins) {
          for (const { joint, bind } of pin.tracks) joint.quaternion.copy(bind);
          if (i > 0) {
            aimLimb(pin.thigh, pin.calf, pin.foot, pin.goal.clone(), pin.pole.clone());
            pin.foot.quaternion.copy(pin.calf.getWorldQuaternion(new Quaternion()).invert().multiply(pin.orientation));
          }
          for (const { joint, values } of pin.tracks) joint.quaternion.toArray(values, i * 4);
        }
      }
      for (const { tracks } of pins) for (const { track, values } of tracks) {
        track.times = clock;
        track.values = values;
      }
    }
    const lastClosure = keys.reduce((previous, [, pose], index) => {
      const closed = pose.lids ? pose.lids.some(weight => weight > 0) : (pose.blink ?? 0) > 0;
      return closed ? index : previous;
    }, -1);
    if (lastClosure >= 0) {
      // A composed take can clamp indefinitely on its final pose. Resume the
      // ambient clock once the authored lids have actually returned to open.
      clip.userData.authoredLidsUntil = lastClosure === keys.length - 1 ? emote.duration + 1 : times[lastClosure + 1];
    }
    return clip;
  });
  joints.forEach((joint, index) => joint.quaternion.copy(rest[index]));
  root.position.copy(basePosition);
  root.updateMatrixWorld(true);
  return clips;
}

export function emoteCollection(group: EmoteGroup, bag: boolean, includeWalks = true): readonly Emote[] {
  if (group === "Victory") return availableVictoryEmotes(bag);
  if (group === "Playful") return availablePlayfulEmotes(bag);
  if (group === "Shy") return availableShyEmotes(bag);
  if (group === "Tsundere") return availableTsundereEmotes(bag);
  if (group === "Expressions") return availableExpressionEmotes(bag);
  if (group === "Roadside") return availableRoadsideEmotes(bag);
  if (group === "Rivalry") return availableRivalryEmotes(bag);
  if (group === "Pit Crew") return availablePitCrewEmotes(bag);
  if (group === "After Hours") return availableAfterHoursEmotes(bag);
  if (group === "Showroom") return availableShowroomEmotes(bag);
  if (group === "Elegant") return availableElegantEmotes(bag);
  if (group === "Performer") return availablePerformerEmotes(bag);
  if (group === "Stoic") return availableStoicEmotes(bag);
  if (group === "Explorer") return availableExplorerEmotes(bag);
  if (group === "Tech") return bag ? [] : TECH_EMOTES;
  if (group === "Workshop") return availableWorkshopEmotes(bag);
  if (group === "Starter") return availableStarterEmotes(bag);
  if (group === "Starter Comedy") return STARTER_COMEDY_EMOTES;
  if (group === "Race Reactions") return availableRaceReactions(bag);
  if (bag) return [garageBreathing(true), ...GARAGE_EMOTES.slice(1).filter(item => compatibleGarageEmotes(item.id)),
    ...BAG_EMOTES, ...SELECTION_EMOTES, ...(includeWalks ? [LOOK_AWAY_EMOTE] : [])];
  return [...GARAGE_EMOTES, ...SELECTION_EMOTES, ...(includeWalks ? [LOOK_AWAY_EMOTE, ...WALK_EMOTES] : [])];
}

export function garagePreviewCollection(group: EmoteGroup | "Best", bag: boolean): readonly Emote[] {
  if (group !== "Garage" && group !== "Best") return emoteCollection(group, false);
  const library = new Map(EMOTE_GROUPS.flatMap(pack => emoteCollection(pack, false)).map(emote => [emote.id, emote]));
  const picks = (group === "Best" ? BEST_EMOTE_IDS : GARAGE_PICK_IDS).flatMap(id => library.get(id) ?? []);
  return group === "Best" ? picks : [...picks, ...emoteCollection("Garage", false).filter(emote => !GARAGE_PICK_IDS.includes(emote.id)),
    ...(bag ? BAG_EMOTES : [])];
}

export function findGaragePreviewEmote(id: string, bag: boolean): Emote | undefined {
  if (id === LOOK_AWAY_EMOTE.id) return LOOK_AWAY_EMOTE;
  if (bag && id.startsWith("bag-")) return BAG_EMOTES.find(emote => emote.id === id);
  if (bag) {
    const roadside = availableRoadsideEmotes(true).find(item => item.id === id);
    if (roadside) return roadside;
  }
  for (const group of EMOTE_GROUPS) {
    const emote = emoteCollection(group, false).find(item => item.id === id);
    if (emote) return emote;
  }
}

export type CreatorEmoteMode = "basic" | "personality";

// Small, front-facing gestures keep the face and its colors in view while editing.
const creatorBasics = GARAGE_EMOTES.filter(({ id }) => ["001", "002", "003"].includes(id));
const creatorBagBasics = [garageBreathing(true), ...creatorBasics.filter(({ id }) => id !== "001")];

/** The creator previews each personality's signature gestures. The roster interleaves them
 * with ordinary garage actions and stances, respecting any carried bag in both views. */
export function rosterGarageEmotes(personality: CharacterPersonality, bag: boolean, creator?: CreatorEmoteMode): Emote[] {
  const basic = bag ? creatorBagBasics : creatorBasics;
  if (creator === "basic") return basic;
  const eligible = new Map(EMOTE_GROUPS.flatMap(group => emoteCollection(group, bag)).map(emote => [emote.id, emote]));
  const personal = personalityEmoteIds(personality).flatMap(id => eligible.get(id) ?? []);
  if (creator === "personality") return personal.length ? personal : basic;
  const automatic = automaticGarageEmoteIds(bag).flatMap(id => findGaragePreviewEmote(id, bag) ?? []);
  const ordinary = automatic.filter(emote => !SELECTION_EMOTES.includes(emote));
  const stances = automatic.filter(emote => SELECTION_EMOTES.includes(emote));
  const pool = new Map<string, Emote>();
  for (let i = 0; i < Math.max(personal.length, ordinary.length, stances.length); i++) {
    for (const emote of [personal[i], ordinary[i], stances[i]]) {
      if (emote) pool.set(emote.id, emote);
    }
  }
  return [...pool.values()];
}

export function buildGarageEmotes(root: Object3D, bag = false, previewPacks = false) {
  if (previewPacks) return buildEmoteClips(root, EMOTE_GROUPS.flatMap(group => emoteCollection(group, bag)));
  const idle = GARAGE_EMOTES.filter(({ id }) => id !== "001" && (id === "010" || AUTOMATIC_GARAGE_EMOTE_IDS.includes(id)));
  return buildEmoteClips(root, [garageBreathing(bag), ...idle, QUIET_THANK_YOU, ...(bag ? BAG_EMOTES : SELECTION_EMOTES)]);
}
