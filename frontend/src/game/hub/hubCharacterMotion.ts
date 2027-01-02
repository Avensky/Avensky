import { lateralPose, pullUpMotion, runningJump } from "./hubLedgeMotion";
import { createLedgeTravel } from "./hubLedgeTravel";
import { airAction, AIR_ACTIONS, createParkourPlayback, PARKOUR_CLIPS, parkourClips, type ParkourClip } from "./hubParkourMotion";
import { createHubBalance } from "./hubBalance";
import { createGreetingClock, GREETING_CLIPS } from "./hubGreetingMotion";
import { fitRunning } from "./fitRunning";
import { measureHubGait } from "./measureHubGait";
import { createHubSkirt } from "./hubSkirt";
export { measureHubGait } from "./measureHubGait";
import { createHubHandContacts } from "./hubHandContacts";
import { AnimationMixer, MathUtils, Vector3, type AnimationAction, type Object3D } from "three";
import { HAIL_CAB, PICKUP_THANKS } from "../characters/everydayEmotes";
import { buildEmoteClips, type Emote } from "../characters/garageEmotes";
import { garageWalkingCycle } from "../characters/garageWalkingCycle";
import type { HubActor } from "./hubStore";
import { DEFAULT_GAIT_RIG, gaitCycleDistance, gaitPhase, sampleHubGait, type GaitFootRig, type GaitRig } from "./hubGait";
import { createHubMotionPresentation, type HubMotionActor } from "./hubMotionPresentation";
import { createHubVaultEmotes, displayedVaultProgress, vaultBlend, VAULT_CROSS_END, VAULT_MIN_HEIGHT, VAULT_MAX_HEIGHT, DEFAULT_VAULT_HEIGHT, VAULT_MOTIONS, DEFAULT_VAULT_RIG, type VaultRig, type VaultMotion } from "./hubVaultMotion";
import { createHubJumpEmotes, sampleJumpAirWeights, sampleJumpTransitionWeights,
  HUB_JUMP_MOTIONS, JUMP_LAUNCH_SECONDS, JUMP_LAND_SECONDS, type HubJumpMotion } from "./hubJumpMotion";

export type { HubMotionPresentation } from "./hubMotionPresentation";

export type HubGesture = { kind: "talk" | "toss" | "catch"; startedAt: number };
type Pose = Emote["keys"][number][1];
type Motion = "idle" | "walk" | "brisk" | "run" | "backRun" | "backWalk" | VaultMotion | HubJumpMotion | "runningJump" | "pullUp" | "air" | "tread" | "swim" | "climb" | "hang" | "shimmy" | "corner" | "dead" | HubGesture["kind"] | ParkourClip | "hailCab" | "pickupThanks" | "handshake" | "highFive" | "fistBump";
const motions: readonly Motion[] = ["idle", "walk", "brisk", "run", "backRun", "backWalk", ...VAULT_MOTIONS, ...HUB_JUMP_MOTIONS, "runningJump", "pullUp", "air", "tread", "swim", "climb", "hang", "shimmy", "corner", ...PARKOUR_CLIPS, "dead", "talk", "toss", "catch", "hailCab", "pickupThanks", "handshake", "highFive", "fistBump"];
type MotionState = { weights: Record<Motion, number>; speed: number; gestureTime: number };
const createMotionState = (): MotionState => ({
  weights: { idle: 1, walk: 0, brisk: 0, run: 0, backRun: 0, backWalk: 0, vault: 0, vaultLowFar: 0, vaultHighNear: 0, vaultHighFar: 0,
    wallRunL: 0, wallRunR: 0, wallKickL: 0, wallKickR: 0, ledgeLeapL: 0, ledgeLeapR: 0,
    hailCab: 0, pickupThanks: 0, handshake: 0, highFive: 0, fistBump: 0, heavyLand: 0, releaseGrip: 0, downClimb: 0, wallHold: 0,
    jumpTakeoff: 0, jumpRise: 0, jumpApex: 0, jumpFall: 0, jumpLand: 0, runningJump: 0, pullUp: 0, air: 0, tread: 0, swim: 0, climb: 0, hang: 0, shimmy: 0, corner: 0, dead: 0, talk: 0, toss: 0, catch: 0 },
  speed: 0, gestureTime: 0,
});
// Three evaluates every track for any positive action weight. End a completed
// fade instead of evaluating invisible gait/gesture tracks indefinitely.
const FINISHED_FADE_WEIGHT = 1e-6;

/** Fit this character's two original arms to collision-derived rail contact
 * targets once at rig creation, without new models or per-frame allocations.
 */
export function measureHubVaultRig(root: Object3D): VaultRig {
  root.updateWorldMatrix(true, true);
  const measures = (["l", "r"] as const).flatMap(side => {
    const shoulder = root.getObjectByName(`upperarm_${side}`);
    const elbow = root.getObjectByName(`lowerarm_${side}`);
    const wrist = root.getObjectByName(`hand_${side}`);
    if (!shoulder || !elbow || !wrist) return [];
    const a = root.worldToLocal(shoulder.getWorldPosition(new Vector3()));
    const b = root.worldToLocal(elbow.getWorldPosition(new Vector3()));
    const c = root.worldToLocal(wrist.getWorldPosition(new Vector3()));
    const reach = a.distanceTo(b) + b.distanceTo(c);
    return reach > .25 && reach < 1.5 ? [{ height: a.y, depth: a.z, reach }] : [];
  });
  if (!measures.length) return DEFAULT_VAULT_RIG;
  const average = (get: (item: typeof measures[number]) => number) =>
    measures.reduce((sum, item) => sum + get(item), 0) / measures.length;
  const armReach = average(item => item.reach);
  return {
    // Dorian's shorter forearms pass inside his raised knees at the
    // village rig's narrow brace. Targets are in half-shoulder widths.
    braceSpread: root.userData.animationRigName === "Dorian" ? 1.72 : undefined,
    skirtRoom: root.userData.skirtHandRoom,
    shoulderHeight: average(item => item.height),
    shoulderDepth: average(item => item.depth),
    armReach,
    scale: Math.min(1.5, Math.max(.7, armReach / DEFAULT_VAULT_RIG.armReach)),
  };
}

function idlePose(phase: number): Pose {
  // Cockpit and door IK capture the first idle key as their neutral pose.
  const breath = Math.sin(phase), settle = (1 - Math.cos(phase)) * .5;
  return {
    torso: [breath * .009, settle * .009, breath * .005],
    head: [-breath * .006 + settle * .002, -settle * .015, -.004 * breath],
    left: [[.24, -1, 0], [.30, -1, .18]], right: [[-.24, -1, 0], [-.30, -1, .18]],
    wrists: { l: [.017 * settle, .023 * settle, .01 * breath], r: [.014 * settle, -.025 * settle, -.01 * breath] },
    fingers: ["cup", "cup"],
  };
}
const loop = (id: Motion, duration: number, pose: (phase: number) => Pose, samples = 16): Emote => ({
  id: `hub-${id}`, name: id, duration,
  keys: Array.from({ length: samples + 1 }, (_, index) => [index / samples, pose(index === samples ? 0 : index / samples * Math.PI * 2)] as const),
});

// The server floats the actor with its feet .79 m below the surface. Only
// offset the local mesh, keeping the body and the kick relative to that plane.
function waterPose(rig: GaitRig, phase: number, swimming: boolean): Pose {
  const stroke = Math.sin(phase), sweep = Math.cos(phase);
  const kick = swimming ? Math.sin(2 * phase) : stroke;
  const hipY = (swimming ? .58 : .32) + .015 * Math.cos(2 * phase);
  const foot = (leg: GaitFootRig, sign: number) => {
    const beat = sign * kick;
    return swimming
      ? [0, hipY - .22 + .12 * beat - leg.ankle[1], -.87 * leg.length, 0, 2.38 + .14 * beat] as const
      : [.06 * sign, hipY - .70 * leg.length - leg.ankle[1], .13 * beat, 0, .45 + .16 * beat] as const;
  };
  const arm = (side: number) => swimming ? [
    [side * (.38 - .17 * side * stroke), -.25 + side * .19 * sweep, .36 + side * .52 * stroke],
    [-side * .18, -.28 + side * .22 * sweep, .86 + side * .18 * stroke],
  ] as const : [
    [.75 * side, -.5, .15], [.48 * side * sweep, -.15 + .1 * stroke, .68],
  ] as const;
  return {
    rise: hipY - (rig.feet.l.hip[1] + rig.feet.r.hip[1]) / 2,
    pelvis: [swimming ? 1.14 : .13, 0, 0],
    torso: swimming ? [-.18, .025 * stroke, .10 * sweep] : [.025 * sweep, .03 * stroke, 0],
    head: swimming ? [-.78, .06 * stroke, -.06 * sweep] : [-.12, 0, 0],
    left: arm(1), right: arm(-1), fingers: ["open", "open"],
    feet: { l: foot(rig.feet.l, 1), r: foot(rig.feet.r, -1) },
    knees: swimming ? { l: [.08, -1, .2], r: [-.08, -1, .2] } : undefined,
  };
}

/** These clips never use the garage's circular walking root motion. Bone axes
 * are fitted by the same IK retargeter used for the shipped hero animations.
 */
export const createHubCharacterEmotes = (
  rig: GaitRig = DEFAULT_GAIT_RIG, vaultRig: VaultRig = DEFAULT_VAULT_RIG,
): readonly Emote[] => [
  loop("idle", 4.6, idlePose),
  rig.walk ? { id: "hub-walk", name: "walk", duration: 1, keys: rig.walk.keys }
    : loop("walk", 1, phase => sampleHubGait(phase / (Math.PI * 2), "walk", rig), 64),
  ...(["brisk", "run"] as const).map(kind => loop(kind, 1, phase => fitRunning(phase / (Math.PI * 2), kind, rig), 64)),
  loop("backRun", 1, phase => sampleHubGait(phase / (Math.PI * 2), "run", rig, true), 64),
  loop("backWalk", 1, phase => sampleHubGait(phase / (Math.PI * 2), "backWalk", rig, true), 64),
  // Four precompiled variants fit server-owned rail geometry; animation
  // tracks contain no translation of the physics character.
  ...createHubVaultEmotes(vaultRig, rig.scale, !!rig.runner),
  ...createHubJumpEmotes(rig.scale), runningJump(rig.scale), pullUpMotion(rig.scale),
  { id: "hub-air", name: "air", duration: 1, keys: [0, 1].map(time => [time, {
    torso: [.075, 0, 0], head: [-.04, 0, 0],
    left: [[.32, -.85, .3], [.05, -.55, .7]], right: [[-.32, -.85, .3], [-.05, -.55, .7]],
    feet: { l: [0, .18, .05], r: [0, .27, -.09] },
  }] as const) },
  loop("tread", 2.0, phase => waterPose(rig, phase, false), 32),
  loop("swim", 1.2, phase => waterPose(rig, phase, true), 32),
  loop("climb", 1.55, phase => ({
    torso: [-.16,.06*Math.sin(phase),0], head: [.06,0,0],
    left: [[.34,-.12+.48*Math.sin(phase),.65],[.27,.32+.34*Math.sin(phase),.82]],
    right: [[-.34,-.12-.48*Math.sin(phase),.65],[-.27,.32-.34*Math.sin(phase),.82]],
    feet: { l:[0,.19+.16*Math.sin(phase),.24],
      r:[0,.19-.16*Math.sin(phase),.24] },
  }),32),
  loop("hang", 1.75, phase=>({
    torso: [-.18 + .02*Math.sin(phase), 0, 0], head: [.12,0,0],
    left: [[.34,.62,.30],[.30,.89,.20]],
    right: [[-.34,.62,.30],[-.30,.89,.20]],
    feet:{l:[0,.23,.17],r:[0,.19,-.09]},
  }), 24),
  loop("shimmy", 1.2, phase => lateralPose(phase, rig.scale, false), 32),
  loop("corner", .7, phase => lateralPose(phase, rig.scale, true), 32),
  ...parkourClips(rig.scale),
  { id:"hub-dead", name:"dead", duration:1, keys:[0,1].map(time=>[time,{
    rise:-.34, torso:[.58,0,0], head:[-.28,0,0],
    left:[[.40,-.65,.15],[.5,-.9,.4]],
    right:[[-.40,-.65,.15],[-.5,-.9,.4]],
    feet:{l:[0,.17,.20],r:[0,.16,-.18]},
  }] as const) },
  loop("talk", 3.6, phase => ({
    torso: [.012, Math.sin(phase) * .025, 0], head: [.015 + Math.sin(phase) * .025, Math.sin(phase * 2) * .045, 0],
    rightHand: [-1.22, -.57 + Math.sin(phase) * .07, .48 + Math.cos(phase) * .08],
    face: [.12, .08 + Math.sin(phase) * .04],
  })),
  { id: "hub-toss", name: "toss", duration: 1.3, keys: [
    [0, {}], [.16, { rightHand: [-1.25, -.72, .15], torso: [0, -.06, 0] }],
    [.3, { rightHand: [-.94, -.32, .68], torso: [.025, .035, 0] }],
    [.5, { rightHand: [-.86, -.12, .83], torso: [.035, .055, 0] }],
    [.76, { rightHand: [-1.12, -.53, .47] }], [1, {}],
  ] },
  { id: "hub-catch", name: "catch", duration: 1.2, keys: [
    [0, {}], [.25, { rightHand: [-1.05, -.3, .72], torso: [.02, -.02, 0] }],
    [.54, { rightHand: [-.85, -.2, .77], torso: [.035, -.045, 0] }],
    [.76, { rightHand: [-.86, -.37, .46] }], [1, {}],
  ] },
  { ...HAIL_CAB, id: "hub-hailCab", name: "hailCab" },
  { ...PICKUP_THANKS, id: "hub-pickupThanks", name: "pickupThanks" },
  ...GREETING_CLIPS,
];
export const HUB_CHARACTER_EMOTES = createHubCharacterEmotes();

const FULL_STRIDE_SPEED = .75;
type MotionInput = Pick<HubActor, "speed" | "grounded" | "swimming" | "climbing" | "climb_mode" | "climb_shift" | "vaulting" | "vault_progress" | "vertical_speed" | "dead" | "parkour">;
function sampleMotionWeights(actor: MotionInput, gesture: HubGesture | undefined, now: number, state: MotionState) {
  const speed = MathUtils.clamp(Number.isFinite(actor.speed) ? actor.speed : 0, 0, 8);
  const movement = speed < .035 ? 0 : MathUtils.clamp(speed / FULL_STRIDE_SPEED, 0, 1);
  const brisk = MathUtils.smoothstep(speed, 1.05, 2.45);
  const run = MathUtils.smoothstep(speed, 2.7, 4.6);
  const weights = state.weights;
  weights.idle = actor.grounded ? 1 - movement : 0;
  weights.walk = actor.grounded ? movement * (1 - brisk) * (1 - run) : 0;
  weights.brisk = actor.grounded ? movement * brisk * (1 - run) : 0;
  weights.run = actor.grounded ? movement * run : 0;
  weights.backRun = 0; weights.backWalk = 0; weights.vault = 0;
  weights.vaultLowFar = weights.vaultHighNear = weights.vaultHighFar = 0;
  weights.runningJump = weights.pullUp = 0;
  for (const name of PARKOUR_CLIPS) weights[name] = 0;
  weights.air = actor.grounded ? 0 : 1;
  weights.jumpTakeoff = weights.jumpRise = weights.jumpApex = weights.jumpFall = weights.jumpLand = 0;
  // Keep the old air pose for peers whose server lacks vertical velocity.
  if (!actor.grounded && !actor.swimming && !actor.climbing && !actor.vaulting && !actor.dead) {
    const air = sampleJumpAirWeights(actor.vertical_speed);
    weights.jumpRise = air.rise;
    weights.jumpApex = air.apex;
    weights.jumpFall = air.fall;
    weights.air = air.legacy;
    if (actor.parkour) {
      weights.air = weights.jumpRise = weights.jumpApex = weights.jumpFall = 0;
      weights[airAction(actor.parkour)] = 1;
    }
  }
  weights.tread = 0; weights.swim = 0; weights.climb = 0;
  weights.hang = 0; weights.shimmy = 0; weights.corner = 0; weights.dead = 0;
  weights.talk = 0; weights.toss = 0; weights.catch = 0;
  weights.hailCab = weights.pickupThanks = 0;
  weights.handshake = weights.highFive = weights.fistBump = 0;
  if (actor.swimming) {
    const stroke = MathUtils.smoothstep(speed, .08, .7);
    weights.idle = weights.walk = weights.brisk = weights.run = weights.air = 0;
    weights.jumpRise = weights.jumpApex = weights.jumpFall = 0;
    weights.tread = 1 - stroke;
    weights.swim = stroke;
  }
  if (actor.climbing) {
    weights.idle = weights.walk = weights.brisk = weights.run = weights.air =
      weights.tread = weights.swim =
      weights.jumpRise = weights.jumpApex = weights.jumpFall = 0;
    if(actor.climb_mode==="cornering")weights.corner=1;
    else if(Math.abs(actor.climb_shift??0)>.06)weights.shimmy=1;
    else if(actor.climb_mode==="hanging")weights.hang=1;
    else weights.climb=1;
  }
  if (actor.vaulting) {
    weights.idle = weights.walk = weights.brisk = weights.run = weights.backRun =
      weights.backWalk = weights.air = weights.climb = weights.hang =
      weights.shimmy = weights.corner = weights.swim = weights.tread =
      weights.jumpRise = weights.jumpApex = weights.jumpFall = 0;
    weights.vault = 1;
  }
  if (actor.dead) {
    weights.idle = weights.walk = weights.brisk = weights.run = weights.air =
      weights.tread = weights.swim = weights.climb = weights.hang = weights.shimmy =
        weights.corner = weights.backWalk = weights.vault = weights.backRun =
        weights.jumpRise = weights.jumpApex = weights.jumpFall = 0;
    weights.dead = 1;
  }
  const elapsed = gesture ? Math.max(0, (now - gesture.startedAt) / 1000) : 0;
  const gestureTime = gesture?.kind === "catch" ? elapsed - .6 : elapsed;
  if (gesture && actor.grounded && !actor.swimming && !actor.climbing && !actor.vaulting && !actor.dead && speed < .2 && (gesture.kind === "talk"
    || (gestureTime >= 0 && gestureTime < (gesture.kind === "toss" ? 1.3 : 1.2)))) {
    weights.idle = 0; weights.walk = 0; weights.brisk = 0; weights.run = 0;
    weights[gesture.kind] = 1;
  }
  state.speed = speed; state.gestureTime = gestureTime;
  return state;
}

/** Keep reverse stepping separate from heading: the avatar keeps looking
 * forward, but both planted feet travel in the opposite stance direction.
 * Used only for real backward displacement, never for a camera rotation. */
export function applyReverseGait(weights: Record<Motion, number>, backward: boolean,
  speed: number) {
  if (!backward) return;
  // Reverse pace is slower than forward running. Decide its own transition
  // point from actual reverse speed, not the forward sprint's 4.6 m/s limit.
  // Finish before brisk travel. Blending the short step with the running
  // flight phase at that speed leaves neither foot planted.
  const quick = MathUtils.smoothstep(Number.isFinite(speed) ? speed : 0, 1.5, 2.4);
  const movement = weights.walk + weights.brisk + weights.run;
  weights.backWalk = movement * (1-quick);
  weights.backRun = movement * quick;
  weights.walk = weights.brisk = weights.run = 0;
}

/** Standalone callers receive an independent result. The live controller below
 * owns and reuses its sampler state, without sharing mutable weights with peers.
 */
export function hubMotionWeights(actor: MotionInput, gesture?: HubGesture, now = performance.now()) {
  return sampleMotionWeights(actor, gesture, now, createMotionState());
}

/** One mixer belongs to one cloned hero, and never changes the outer actor's
 * transform. Evaluating paused actions keeps walk/run on the same gait phase.
 */
export function createHubCharacterMotion(root: Object3D) {
  root.updateMatrixWorld(true);
  const rig = measureHubGait(root);
  const vaultRig = measureHubVaultRig(root);
  const contacts = createHubHandContacts(root);
  // A rig with articulated legs can absorb a hard landing even without
  // a fitted running cycle. Keep ordinary braking and banking opt-in.
  const balance = rig.runner || contacts ? createHubBalance() : undefined;
  const skirt = createHubSkirt(root);
  const walkDistance = gaitCycleDistance("walk", rig);
  const briskDistance = gaitCycleDistance("brisk", rig);
  const runDistance = gaitCycleDistance("run", rig);
  const backWalkDistance = gaitCycleDistance("backWalk", rig);
  const clips = buildEmoteClips(root, createHubCharacterEmotes(rig, vaultRig));
  const mixer = new AnimationMixer(root);
  const actions = clips.map(clip => {
    const action = mixer.clipAction(clip); action.play(); action.paused = true; return action;
  });
  // Only fit lateral clips an actor actually uses. The IK compiler needs
  // the rest pose. These weights are all reapplied before drawing this frame.
  const steps = new Map<number, { action: AnimationAction; stride: number; weight: number }>();
  function fitStep(key: number) {
    contacts?.restore();
    for (const action of actions) action.setEffectiveWeight(0);
    for (const step of steps.values()) step.action.setEffectiveWeight(0);
    mixer.update(0);
    root.updateMatrixWorld(true);
    const { emote, stride } = garageWalkingCycle(root, key >= 8, key % 8);
    const [clip] = buildEmoteClips(root, [emote]);
    const action = mixer.clipAction(clip);
    action.play(); action.paused = true;
    steps.set(key, { action, stride, weight: 0 });
  }
  const sampled = createMotionState();
  const weights = { ...sampled.weights };
  const priorFeet = new Vector3();
  const presentation = createHubMotionPresentation();
  const travel = createLedgeTravel();
  const playback = createParkourPlayback();
  const greetingClock = createGreetingClock();
  let greetingPhase = 0;
  let pickupStage: NonNullable<HubActor["taxi"]>["stage"] | undefined;
  let pickupElapsed = 0, pickupDone = false;
  let hasFeet = false, direction = 1, bearing = 0;
  let time = 0, phase = 0, disposed = false;
  // Edge-triggered visual takeoff/landing; never delays controller input.
  let knownContact = false, wasGrounded = false, wasFreeAir = false;
  let vaultImpact = 0, running = false, flight = 0, lift = 0;
  let previousAirSpeed = 0, impactSpeed = 0;
  let launchElapsed = Infinity, landingElapsed = Infinity;
  function reset() {
    if (disposed) return;
    time = 0; phase = 0; hasFeet = false; direction = 1; bearing = 0; priorFeet.set(0, 0, 0);
    for (const step of steps.values()) {
      step.weight = 0; step.action.setEffectiveWeight(0); step.action.time = 0;
    }
    knownContact = false; wasGrounded = false; wasFreeAir = false;
    previousAirSpeed = 0; impactSpeed = 0; vaultImpact = 0; running = false; flight = lift = 0;
    balance?.reset();
    launchElapsed = Infinity; landingElapsed = Infinity;
    contacts?.reset();
    skirt?.reset();
    presentation.reset();
    travel.reset();
    playback.reset();
    greetingPhase = greetingClock(undefined, 0);
    pickupStage = undefined; pickupElapsed = 0; pickupDone = false;
    motions.forEach((motion, index) => {
      weights[motion] = motion === "idle" ? 1 : 0;
      actions[index].setEffectiveWeight(weights[motion]); actions[index].time = 0;
    });
    mixer.update(0); root.updateMatrixWorld(true);
  }
  reset();
  return {
    reset,
    update(delta: number, actor: HubMotionActor, gesture?: HubGesture, now = performance.now()) {
      if (disposed) return;
      const dt = MathUtils.clamp(delta, 0, .1);
      const shown = presentation.sample(delta, actor);
      const state = sampleMotionWeights(shown, gesture, now, sampled);
      time += dt;
      const freeAir = !shown.grounded && !shown.swimming &&
        !shown.climbing && !shown.vaulting && !shown.dead;
      const supportedGround = shown.grounded && !shown.swimming &&
        !shown.climbing && !shown.vaulting && !shown.dead;
      const pull = supportedGround ? actor.presentation?.pullUp : undefined;
      const serverY = shown.vertical_speed;
      const continuous = delta > 0 && delta <= .1 && (!actor.presentation || presentation.continuous);
      const ledge = travel.sample(shown, dt, continuous);
      const park = playback.sample(shown, dt, continuous, freeAir);
      if (!freeAir || !continuous || !Number.isFinite(serverY)) running = false;
      if (knownContact && continuous) {
        if (freeAir && wasGrounded && typeof serverY === "number" && serverY > .45) {
          launchElapsed = 0; landingElapsed = Infinity;
          running = !!rig.runner && direction > 0 && weights.brisk + weights.run > .45;
        } else if (supportedGround && vaultImpact > 0) {
          landingElapsed = 0; impactSpeed = vaultImpact;
        } else if (supportedGround && wasFreeAir && previousAirSpeed < -1) {
          landingElapsed = 0; impactSpeed = -previousAirSpeed; launchElapsed = Infinity;
        }
      }
      // The vault never enters free fall. Arm a single recovery only during
      // the descent and consume it on confirmed support. A blocked crossing
      // returns to ordinary airborne motion and cancels this pending load.
      vaultImpact = rig.runner && shown.vaulting && !shown.dead && !shown.swimming && !shown.climbing
        && (shown.vault_progress ?? 0) >= VAULT_CROSS_END
        ? 3.6 + 2.4 * MathUtils.smoothstep(shown.vault_height || DEFAULT_VAULT_HEIGHT, VAULT_MIN_HEIGHT, VAULT_MAX_HEIGHT) : 0;
      if (!freeAir || !continuous) launchElapsed = Infinity;
      if (!supportedGround || !continuous) landingElapsed = Infinity;
      previousAirSpeed = freeAir && typeof serverY === "number" && serverY < 0 ? serverY : 0;
      knownContact = true; wasGrounded = supportedGround; wasFreeAir = freeAir;
      const transitions = sampleJumpTransitionWeights(launchElapsed, landingElapsed, impactSpeed);
      if (pull) {
        lift = pull.progress;
        state.speed = 0;
        for (const kind of motions) state.weights[kind] = kind === "pullUp" ? 1 : 0;
      } else if (freeAir && shown.parkour) {
        running = false;
        launchElapsed = Infinity;
      } else if (park.drop < .32) {
        const release = 1 - MathUtils.smoothstep(park.drop, .16, .32);
        state.weights.releaseGrip = release;
        for (const key of ["air", "jumpRise", "jumpApex", "jumpFall"] as const) state.weights[key] *= 1 - release;
      } else if (state.weights.climb && (park.hold || park.descending)) {
        state.weights.climb = 0;
        state.weights[park.hold ? "wallHold" : "downClimb"] = 1;
      } else if (running) {
        // Match the observed ballistic phase, including a miss. A catch,
        // water entry or fall from a stationary ledge has its own pose.
        const arc = MathUtils.clamp(.5 - serverY! / 10.3, 0, .999);
        flight = launchElapsed === 0 ? arc : MathUtils.damp(flight, arc, 29, dt);
        state.weights.jumpRise = state.weights.jumpApex = state.weights.jumpFall = 0;
        state.weights.runningJump = 1;
      } else if (freeAir && transitions.launch > 0) {
        state.weights.jumpTakeoff = transitions.launch;
        const remainder = 1 - transitions.launch;
        state.weights.air *= remainder;
        state.weights.jumpRise *= remainder;
        state.weights.jumpApex *= remainder;
        state.weights.jumpFall *= remainder;
      } else if (supportedGround && transitions.land > 0) {
        const hard = MathUtils.smoothstep(impactSpeed, 7, 10);
        state.weights.jumpLand = transitions.land * (1 - hard);
        state.weights.heavyLand = transitions.land * hard;
        for (const kind of ["idle", "walk", "brisk", "run", "backWalk", "backRun"] as const)
          state.weights[kind] *= 1 - transitions.land;
      }
      // A replicated pickup is a cue, never an instruction to move or
      // board. Wait until idle. Once interrupted, don't replay on stopping.
      const stage = actor.taxi?.stage;
      if (stage !== pickupStage) {
        pickupStage = stage; pickupElapsed = 0; pickupDone = false;
      }
      if (!pickupDone && (stage === "waiting" || stage === "ready")) {
        const hail = stage === "waiting";
        const duration = hail ? HAIL_CAB.duration : PICKUP_THANKS.duration;
        const idle = supportedGround && !pull && transitions.land === 0 &&
          state.weights.idle === 1 && Math.abs(actor.speed) < .035;
        if (idle && pickupElapsed < duration) {
          state.weights.idle = 0;
          state.weights[hail ? "hailCab" : "pickupThanks"] = 1;
          pickupElapsed += dt;
        } else if (pickupElapsed > 0 || shown.dead) pickupDone = true;
      }
      const partner = supportedGround && !pull && !actor.taxi && transitions.land === 0 &&
        Math.abs(actor.speed) < .035 ? actor.partner : undefined;
      if (partner) {
        const cue = partner.kind === "fist_bump" ? "fistBump" : partner.kind === "handshake" ? "handshake" : "highFive";
        for (const key of motions) state.weights[key] = key === cue ? 1 : 0;
        greetingPhase = greetingClock(partner, dt);
        if (cue === "fistBump") {
          const reach = MathUtils.smoothstep(greetingPhase, 0, .13) *
            (1 - MathUtils.smootherstep(greetingPhase, .75, .96));
          state.weights.idle = 1 - reach;
          state.weights.fistBump = reach;
        }
      } else greetingClock(undefined, dt);
      if (shown.feet && Number.isFinite(shown.yaw)) {
        const dx = shown.feet[0] - priorFeet.x, dz = shown.feet[2] - priorFeet.z;
        const distance = Math.hypot(dx, dz);
        if (hasFeet && distance > .0005 && distance < 1) {
          // Resolve sideways travel from the rendered feet, including peers
          // and sliding along walls. A stationary turn never takes a step.
          const sin = Math.sin(shown.yaw!), cos = Math.cos(shown.yaw!);
          const angle = Math.atan2(dz * sin - dx * cos, dx * sin + dz * cos);
          const octant = Math.PI / 4;
          if (Math.cos(angle - bearing * octant) < Math.cos(octant * .56))
            bearing = (Math.round(angle / octant) + 8) % 8;
        }
        priorFeet.fromArray(shown.feet); hasFeet = true;
      }
      if (state.speed < .035 || !continuous || !supportedGround || pull || !shown.feet) bearing = 0;
      direction = bearing === 4 ? -1 : 1;
      const lateral = bearing % 4 !== 0;
      const stepWeight = lateral ? state.weights.walk + state.weights.brisk + state.weights.run : 0;
      const stepKey = bearing + (actor.speed > 3 ? 8 : 0);
      if (stepWeight > 0) {
        if (!steps.has(stepKey)) fitStep(stepKey);
        state.weights.walk = state.weights.brisk = state.weights.run = 0;
      }
      // Phase direction reverses only when the body actually moves back.
      // A slow backpedal gets a short dedicated stride rather than a
      // reversed forward-walk blend.
      applyReverseGait(state.weights,direction < 0 && !actor.vaulting,state.speed);
      const blend = 1 - Math.exp(-dt * 14);
      const progress = shown.vaulting ? displayedVaultProgress(actor) : 0;
      const corners = vaultBlend(shown.vault_height || .86, shown.vault_front || .56);
      for (const motion of motions) {
        const target = VAULT_MOTIONS.includes(motion as VaultMotion)
          ? state.weights.vault * corners[motion as VaultMotion]
          : state.weights[motion];
        const next = weights[motion] + (target - weights[motion]) * blend;
        weights[motion] = target === 0 && next < FINISHED_FADE_WEIGHT ? 0 : next;
      }
      let strideWeight = weights.walk + weights.brisk + weights.run + weights.backRun + weights.backWalk;
      let cycleDistance = weights.walk * walkDistance + weights.brisk * briskDistance
        + (weights.run + weights.backRun) * runDistance
        + weights.backWalk * backWalkDistance;
      for (const [key, step] of steps) {
        const target = key === stepKey ? stepWeight : 0;
        step.weight += (target - step.weight) * blend;
        if (target === 0 && step.weight < FINISHED_FADE_WEIGHT) step.weight = 0;
        cycleDistance += step.weight * step.stride;
        strideWeight += step.weight;
      }
      // Resolved movement, including analog input and collision blocking, sets
      // cadence. Neither the clips nor their timing integrate world position.
      if (actor.grounded && !actor.swimming && !actor.climbing && !actor.vaulting && !actor.dead &&
          state.speed >= .035 && cycleDistance > .01) {
        // Fading out idle changes how much of the stride is visible. It must
        // not make the first step race through a fraction of a normal cycle.
        // Keep the shorter step used for steady, very slow analog travel.
        const strideSpeed = Math.min(state.speed, Math.max(FULL_STRIDE_SPEED, state.speed) * strideWeight);
        phase = gaitPhase(phase + direction * dt * Math.min(lateral ? 5 : 2.8, strideSpeed / cycleDistance));
      }
      for (const step of steps.values()) {
        step.action.setEffectiveWeight(step.weight);
        step.action.time = phase;
      }
      for (let index = 0; index < motions.length; index++) {
        const motion = motions[index];
        const action = actions[index];
        action.setEffectiveWeight(weights[motion]);
        action.time = motion === "walk" || motion === "brisk" || motion === "run" ||
            motion === "backRun" || motion === "backWalk" ? phase
          : VAULT_MOTIONS.includes(motion as VaultMotion) ? Math.min(progress, .999)*clips[index].duration
          : motion === "runningJump" ? flight
          : AIR_ACTIONS.includes(motion as typeof AIR_ACTIONS[number]) ? Math.min(.999, park.air) * clips[index].duration
          : motion === "releaseGrip" ? Math.min(park.drop, clips[index].duration * .999)
          : motion === "downClimb" || (motion === "climb" && park.vertical) ? park.phase * clips[index].duration
          : motion === "shimmy" ? ledge.shimmy * clips[index].duration
          : motion === "corner" ? gaitPhase(ledge.corner) * clips[index].duration
          : motion === "pullUp" ? Math.min(lift, .999) * clips[index].duration
          : motion === "jumpTakeoff" ? Math.min(launchElapsed, clips[index].duration * .999)
          : motion === "jumpLand" || motion === "heavyLand" ? Math.min(landingElapsed, clips[index].duration * .999)
          : motion === "jumpRise" || motion === "jumpApex" || motion === "jumpFall" || motion === "air" ? .5
          : motion === "hailCab" || motion === "pickupThanks" ? Math.min(pickupElapsed, clips[index].duration * .999)
          : motion === "handshake" || motion === "highFive" || motion === "fistBump" ? greetingPhase * clips[index].duration
          : motion === "toss" || motion === "catch" ? MathUtils.clamp(state.gestureTime, 0, clips[index].duration)
          : (motion === "talk" && gesture?.kind === "talk" ? state.gestureTime : time) % clips[index].duration;
      }
      contacts?.restore();
      mixer.update(0);
      root.updateMatrixWorld(true);
      const groundedPose = supportedGround && !pull && !partner && continuous && direction > 0 &&
        !(state.weights.talk || state.weights.toss || state.weights.catch || state.weights.hailCab || state.weights.pickupThanks);
      const compression = pull ? MathUtils.smoothstep(lift, .53, .74) * (1 - MathUtils.smoothstep(lift, .75, 1))
        : transitions.land * MathUtils.smoothstep(landingElapsed, 0, .085);
      const hardLanding = groundedPose && impactSpeed > 7 && compression > 0;
      const load = balance?.sample(dt, rig.runner && (groundedPose || pull) || hardLanding ? shown.yaw : undefined,
        rig.runner ? state.speed : 0, compression);
      const gripTime = park.vertical ? (park.descending ? -1 : 1) * park.phase * 1.55 : time;
      contacts?.apply(actor, dt, gripTime, progress, load, ledge, park.air, partner ? greetingPhase : undefined);
      if (supportedGround || freeAir || (shown.climbing && !shown.dead &&
          (shown.climb_mode === "hanging" || shown.climb_mode === "cornering")) ||
          (shown.vaulting && !shown.dead)) {
        const press = pull?.progress ?? (shown.climbing &&
          (shown.climb_contact?.height !== undefined || shown.climb_mode === "cornering") ? 0 : undefined);
        skirt?.update(weights.run + weights.backRun + (stepKey >= 8 ? stepWeight : 0), dt, shown.vaulting ? progress : undefined, press);
      } else skirt?.reset();
      if (launchElapsed !== Infinity) launchElapsed = Math.min(JUMP_LAUNCH_SECONDS, launchElapsed + dt);
      if (landingElapsed !== Infinity) landingElapsed = Math.min(JUMP_LAND_SECONDS, landingElapsed + dt);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      contacts?.reset();
      skirt?.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}
