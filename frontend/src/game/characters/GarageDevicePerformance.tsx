import { useContext, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AnimationMixer, LoopOnce, type Object3D } from "three";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { WalkContext } from "../preview/garageWalkInput";
import { createEmoteProp } from "./emoteProps";
import { buildEmoteClips } from "./garageEmotes";
import { prepareGaragePointLights } from "../preview/garagePointLights";
import { DEVICE_END, DEVICE_RAISE, GARAGE_DEVICE_EMOTE, startDeviceMotion, stepDeviceMotion } from "./garageDeviceMotion";

import type { DeviceCue } from "./garageDeviceCue";
const query = "(prefers-reduced-motion: reduce)";
function subscribeMotion(notify: () => void) {
  const media = window.matchMedia?.(query);
  media?.addEventListener("change", notify);
  document.addEventListener("visibilitychange", notify);
  return () => { media?.removeEventListener("change", notify); document.removeEventListener("visibilitychange", notify); };
}
const prefersStill = () => Boolean(window.matchMedia?.(query).matches);

/** One mixer on the existing equipped rig; no second actor, model download,
 * input owner, or saved appearance change. A settled hold draws no frames. */
export function GarageDevicePerformance({ root, cue }: { root: Object3D; cue: DeviceCue }) {
  const invalidate = useThree(s => s.invalidate);
  const walker = useContext(WalkContext);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const systemReduced = useSyncExternalStore(subscribeMotion, prefersStill, () => false);
  const callbacks = useRef(cue);
  useLayoutEffect(() => { callbacks.current = cue; }, [cue]);
  const running = useRef<{ sample: (time: number) => void; motion: ReturnType<typeof startDeviceMotion>; presented: boolean; finished: boolean } | null>(null);
  useLayoutEffect(() => {
    const prop = createEmoteProp("phone");
    prop.root.visible = true;
    root.add(prop.root);
    const unlight = prepareGaragePointLights(prop.root, "subject");
    root.updateWorldMatrix(true, true);
    const mixer = new AnimationMixer(root);
    const [clip] = buildEmoteClips(root, [GARAGE_DEVICE_EMOTE], new Map([["phone", prop]]));
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
    action.paused = true;
    const motion = startDeviceMotion(cue.mode, callbacks.current.activity);
    const sample = (time: number) => {
      action.time = time;
      mixer.update(0);
      root.updateMatrixWorld(true);
    };
    sample(motion.time);
    running.current = { sample, motion, presented: false, finished: false };
    invalidate();
    return () => {
      running.current = null;
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      unlight?.();
      prop.dispose();
    };
  }, [root, cue.mode, invalidate]);
  useEffect(() => { invalidate(); }, [cue.activity, reduced, systemReduced, invalidate]);
  useEffect(() => {
    const wake = () => { if (!document.hidden) invalidate(); };
    document.addEventListener("visibilitychange", wake);
    return () => document.removeEventListener("visibilitychange", wake);
  }, [invalidate]);
  useFrame((_, delta) => {
    const state = running.current;
    if (!state || state.finished || document.hidden) return;
    const interrupted = cue.mode === "stow" && walker?.moving;
    const more = stepDeviceMotion(state.motion, cue.mode, cue.activity ?? "", delta, reduced || systemReduced || Boolean(interrupted));
    state.sample(state.motion.time);
    if (!state.presented && cue.mode === "hold" && state.motion.time >= DEVICE_RAISE) {
      state.presented = true;
      callbacks.current.onPresented?.();
    }
    if (cue.mode !== "hold" && state.motion.time >= DEVICE_END) {
      state.finished = true;
      callbacks.current.onDone?.();
    } else if (more) invalidate();
  }, -.125);
  return <primitive object={root} dispose={null} />;
}
