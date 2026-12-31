import {
  AnimationMixer, Box3, MathUtils, PropertyBinding,
  type AnimationAction, type AnimationClip, type Mesh, type Object3D, type Skeleton, type SkinnedMesh,
} from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { HubGesture } from "./hubCharacterMotion";

/** Private release asset: standing Uri only, in metres, +Y up, +Z forward,
 * with the soles already on y=0. This is not a selectable player rig. */
export const URI_CHARACTER_URL = "/models/characters/npcs/uri/uri-dorian.v1.glb";
export const URI_CHARACTER_CLIPS = { idle: "UriIdle", talk: "UriTalk", toss: "UriKeyToss" } as const;
export const URI_KEY_TOSS_SECONDS = 1.9;
export const URI_KEY_RELEASE_SECONDS = .25;
export const URI_CLIP_DURATION_TOLERANCE = .05;

type Motion = keyof typeof URI_CHARACTER_CLIPS;
type FaceChannel = "eyeBlinkLeft" | "eyeBlinkRight" | "jawOpen";
type FaceTarget = { mesh: Mesh; index: number; channel: FaceChannel; rest: number };
const faceChannels: readonly FaceChannel[] = ["eyeBlinkLeft", "eyeBlinkRight", "jawOpen"];

function checkedClips(root: Object3D, clips: readonly AnimationClip[]) {
  // The export keeps Dorian's own joint names and authored rest basis. Do not
  // retarget the older village avatar's local shoulder rotations onto it.
  for (const name of ["pelvis", "head", "hand_r"]) {
    if (root.getObjectByName(name)?.type !== "Bone") throw new Error(`Uri model is missing joint ${name}`);
  }
  const result = {} as Record<Motion, AnimationClip>;
  for (const motion of Object.keys(URI_CHARACTER_CLIPS) as Motion[]) {
    const name = URI_CHARACTER_CLIPS[motion];
    const matching = clips.filter(clip => clip.name === name);
    const clip = matching[0];
    if (matching.length !== 1 || !clip || !Number.isFinite(clip.duration) || clip.duration <= 0 || !clip.tracks.length) {
      throw new Error(`Uri model requires one nonempty ${name} clip`);
    }
    for (const track of clip.tracks) {
      const binding = PropertyBinding.parseTrackName(track.name);
      const target = PropertyBinding.findNode(root, binding.nodeName) as Object3D | null;
      // Exported motion belongs to named joints. A scene/root track could
      // move the visible actor away from the server's interaction anchor.
      if (!target || target.type !== "Bone" || !["position", "quaternion", "scale"].includes(binding.propertyName)
        || binding.objectName !== undefined || binding.propertyIndex !== undefined
        || !track.times.length || !Array.from(track.times).every(Number.isFinite)
        || !Array.from(track.values).every(Number.isFinite)) {
        throw new Error(`Uri clip ${name} has an unsupported track ${track.name}`);
      }
    }
    result[motion] = clip;
  }
  if (Math.abs(result.toss.duration - URI_KEY_TOSS_SECONDS) > URI_CLIP_DURATION_TOLERANCE) {
    throw new Error("UriKeyToss must retain the confirmed 1.9 second handoff timing");
  }
  return result;
}

/** Own only cloned objects, bones, morph influences and mixer bindings.
 * Geometry, textures and authored materials remain in the GLTF loader cache.
 * No animation event can award a loan, release keys or alter quest state. */
export function prepareUriCharacter(scene: Object3D, animations: readonly AnimationClip[]) {
  const root = clone(scene);
  const skeletons = new Set<Skeleton>();
  const face: FaceTarget[] = [];
  root.traverse(object => {
    const mesh = object as SkinnedMesh;
    if (mesh.isSkinnedMesh) skeletons.add(mesh.skeleton);
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.raycast = () => {};
    // An authored arm gesture can extend beyond a static bind-pose bound.
    if (mesh.isSkinnedMesh) mesh.frustumCulled = false;
    if (mesh.morphTargetInfluences) mesh.morphTargetInfluences = [...mesh.morphTargetInfluences];
    for (const channel of faceChannels) {
      const index = mesh.morphTargetDictionary?.[channel];
      if (index !== undefined && mesh.morphTargetInfluences && index < mesh.morphTargetInfluences.length) {
        face.push({ mesh, index, channel, rest: mesh.morphTargetInfluences[index] ?? 0 });
      }
    }
  });
  let clips: Record<Motion, AnimationClip>;
  try {
    clips = checkedClips(root, animations);
    root.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(root, true);
    const height = bounds.max.y - bounds.min.y;
    if (!Number.isFinite(height) || height < 1.35 || height > 2.3 || Math.abs(bounds.min.y) > .12) {
      throw new Error("Uri model must be a grounded character exported in metres");
    }
  } catch (error) {
    for (const skeleton of skeletons) skeleton.dispose();
    throw error;
  }
  root.name = "uri-dorian-v1";
  root.userData.hubActorId = "uri";
  root.userData.npcVisualRevision = "dorian-v1";
  const mixer = new AnimationMixer(root);
  const actions = Object.fromEntries((Object.keys(clips) as Motion[]).map(motion => {
    const action = mixer.clipAction(clips[motion]);
    action.play(); action.paused = true;
    return [motion, action];
  })) as Record<Motion, AnimationAction>;
  let talkWeight = 0;
  let disposed = false;

  function update(delta: number, gesture?: HubGesture, nowMs = performance.now(), reducedMotion = false) {
    if (disposed) return;
    const seconds = Number.isFinite(nowMs) ? Math.max(0, nowMs / 1000) : 0;
    const step = Number.isFinite(delta) ? MathUtils.clamp(delta, 0, .1) : 0;
    const talkTarget = !reducedMotion && gesture?.kind === "talk" ? 1 : 0;
    talkWeight = reducedMotion ? 0 : MathUtils.damp(talkWeight, talkTarget, 9, step);
    // Sample from the authoritative presentation timestamp. Loading during a
    // toss resumes its current pose; entering later cannot replay the toss.
    const age = gesture?.kind === "toss" && Number.isFinite(gesture.startedAt) ? seconds - gesture.startedAt / 1000 : -1;
    const toss = !reducedMotion && age >= 0 && age < clips.toss.duration
      ? MathUtils.smoothstep(age, 0, .06) * (1 - MathUtils.smoothstep(age, clips.toss.duration - .2, clips.toss.duration)) : 0;
    const talk = talkWeight * (1 - toss);
    actions.idle.time = reducedMotion ? 0 : seconds % clips.idle.duration;
    actions.talk.time = reducedMotion ? 0 : seconds % clips.talk.duration;
    actions.toss.time = MathUtils.clamp(age, 0, clips.toss.duration);
    actions.idle.setEffectiveWeight((1 - talkWeight) * (1 - toss));
    actions.talk.setEffectiveWeight(talk);
    actions.toss.setEffectiveWeight(toss);
    mixer.update(0);

    // These optional canonical morphs are ambient facial motion. They do not
    // claim audio/phoneme synchronization or replace the existing Uri voice.
    const blinkPhase = seconds % 4.7;
    const blink = reducedMotion ? 0 : MathUtils.smoothstep(blinkPhase, 4.42, 4.50)
      * (1 - MathUtils.smoothstep(blinkPhase, 4.50, 4.62));
    const jaw = reducedMotion ? 0 : talk * (.055 + .085 * Math.max(0, Math.sin(seconds * 9.2))
      + .025 * Math.max(0, Math.sin(seconds * 17.3)));
    for (const target of face) {
      target.mesh.morphTargetInfluences![target.index] = MathUtils.clamp(target.rest + (target.channel === "jawOpen" ? jaw : blink), 0, 1);
    }
    root.updateMatrixWorld(true);
  }
  // Arm-down idle is applied before the first visible frame, including when
  // reduced motion is enabled. Never expose the export's raw rest/T pose.
  update(0, undefined, 0, true);
  return {
    root, update,
    dispose() {
      if (disposed) return;
      disposed = true;
      mixer.stopAllAction(); mixer.uncacheRoot(root);
      for (const skeleton of skeletons) skeleton.dispose();
    },
  };
}
