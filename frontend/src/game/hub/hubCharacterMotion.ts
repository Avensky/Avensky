import { AnimationMixer, MathUtils, type Object3D } from "three";
import { buildEmoteClips, type Emote } from "../characters/garageEmotes";
import type { HubActor } from "./hubStore";

export type HubGesture = { kind: "talk" | "toss" | "catch"; startedAt: number };
type Pose = Emote["keys"][number][1];
type Motion = "idle" | "walk" | "run" | "air" | HubGesture["kind"];
const motions: readonly Motion[] = ["idle", "walk", "run", "air", "talk", "toss", "catch"];

function stridePose(phase: number, running: boolean): Pose {
  const stride = running ? .37 : .23;
  const lift = running ? .22 : .105;
  const left = Math.cos(phase), right = -left;
  const leftLift = Math.max(0, -Math.sin(phase)), rightLift = Math.max(0, Math.sin(phase));
  return {
    // All travel/yaw belongs to HubActor. Only the mesh's bounded vertical
    // settling and retargeted limbs move inside that authoritative frame.
    rise: running ? -.105 + Math.abs(Math.sin(phase)) * .022 : -.043,
    torso: [running ? .12 : .025, Math.sin(phase) * .035, 0],
    head: [running ? -.055 : -.015, -Math.sin(phase) * .02, 0],
    left: [[.16, -1, -left * (running ? .65 : .35)], [0, running ? -.48 : -1, running ? .75 : .16]],
    right: [[-.16, -1, -right * (running ? .65 : .35)], [0, running ? -.48 : -1, running ? .75 : .16]],
    feet: {
      l: [0, leftLift * lift, left * stride, 0, -leftLift * .2],
      r: [0, rightLift * lift, right * stride, 0, -rightLift * .2],
    },
  };
}

const idlePose = (phase: number): Pose => ({
  torso: [Math.sin(phase) * .009, 0, 0], head: [-Math.sin(phase) * .006, 0, 0],
});
const loop = (id: Motion, duration: number, pose: (phase: number) => Pose): Emote => ({
  id: `hub-${id}`, name: id, duration,
  keys: Array.from({ length: 17 }, (_, index) => [index / 16, pose(index === 16 ? 0 : index / 16 * Math.PI * 2)] as const),
});

/** These clips never use the garage's circular walking root motion. Bone axes
 * are fitted by the same IK retargeter used for the shipped hero animations.
 */
export const HUB_CHARACTER_EMOTES: readonly Emote[] = [
  loop("idle", 4.6, idlePose),
  loop("walk", 1, phase => stridePose(phase, false)),
  loop("run", 1, phase => stridePose(phase, true)),
  { id: "hub-air", name: "air", duration: 1, keys: [0, 1].map(time => [time, {
    torso: [.075, 0, 0], head: [-.04, 0, 0],
    left: [[.32, -.85, .3], [.05, -.55, .7]], right: [[-.32, -.85, .3], [-.05, -.55, .7]],
    feet: { l: [0, .18, .05], r: [0, .27, -.09] },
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
];

export function hubMotionWeights(actor: Pick<HubActor, "speed" | "grounded">, gesture?: HubGesture, now = performance.now()) {
  const speed = MathUtils.clamp(Number.isFinite(actor.speed) ? actor.speed : 0, 0, 8);
  const movement = MathUtils.smoothstep(speed, .04, .75);
  const run = MathUtils.smoothstep(speed, 2.5, 5.1);
  const weights: Record<Motion, number> = {
    idle: actor.grounded ? 1 - movement : 0, walk: actor.grounded ? movement * (1 - run) : 0,
    run: actor.grounded ? movement * run : 0, air: actor.grounded ? 0 : 1, talk: 0, toss: 0, catch: 0,
  };
  const elapsed = gesture ? Math.max(0, (now - gesture.startedAt) / 1000) : 0;
  const gestureTime = gesture?.kind === "catch" ? elapsed - .6 : elapsed;
  if (gesture && actor.grounded && speed < .2 && (gesture.kind === "talk"
    || (gestureTime >= 0 && gestureTime < (gesture.kind === "toss" ? 1.3 : 1.2)))) {
    weights.idle = 0; weights.walk = 0; weights.run = 0;
    weights[gesture.kind] = 1;
  }
  return { weights, speed, gestureTime };
}

/** One mixer belongs to one cloned hero, and never changes the outer actor's
 * transform. Evaluating paused actions keeps walk/run on the same gait phase.
 */
export function createHubCharacterMotion(root: Object3D) {
  root.updateMatrixWorld(true);
  const clips = buildEmoteClips(root, HUB_CHARACTER_EMOTES);
  const mixer = new AnimationMixer(root);
  const actions = clips.map(clip => {
    const action = mixer.clipAction(clip); action.play(); action.paused = true; return action;
  });
  const weights: Record<Motion, number> = { idle: 1, walk: 0, run: 0, air: 0, talk: 0, toss: 0, catch: 0 };
  let time = 0, phase = 0, disposed = false;
  return {
    update(delta: number, actor: Pick<HubActor, "speed" | "grounded">, gesture?: HubGesture, now = performance.now()) {
      if (disposed) return;
      const dt = MathUtils.clamp(delta, 0, .1);
      const state = hubMotionWeights(actor, gesture, now);
      time += dt;
      // Signed positions still come from the server; a bounded cadence is only
      // visual, including when an actor teleports or a frame was backgrounded.
      phase = (phase + dt * (.7 + state.speed * .23)) % 1;
      const blend = 1 - Math.exp(-dt * 14);
      motions.forEach((motion, index) => {
        weights[motion] += (state.weights[motion] - weights[motion]) * blend;
        const action = actions[index];
        action.setEffectiveWeight(weights[motion]);
        action.time = motion === "walk" || motion === "run" ? phase
          : motion === "air" ? .5
          : motion === "toss" || motion === "catch" ? MathUtils.clamp(state.gestureTime, 0, clips[index].duration)
          : (motion === "talk" && gesture?.kind === "talk" ? state.gestureTime : time) % clips[index].duration;
      });
      mixer.update(0);
      root.updateMatrixWorld(true);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}
