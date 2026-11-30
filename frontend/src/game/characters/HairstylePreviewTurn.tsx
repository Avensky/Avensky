import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Euler, Quaternion, type Object3D } from "three";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useCharacterPreviewStore } from "./characterPreviewStore";

export function HairstylePreviewTurn({ root, hair, creator, paused }: {
  root?: Object3D; hair: string; creator: boolean; paused: boolean;
}) {
  const head = useMemo(() => root?.getObjectByName("head"), [root]);
  const previousHair = useRef<string | undefined>(undefined);
  const progress = useRef(1);
  const applied = useRef<Object3D | null>(null);
  const offset = useMemo(() => new Quaternion(), []);
  const angles = useMemo(() => new Euler(), []);
  const invalidate = useThree(state => state.invalidate);
  const reducedMotion = usePreferencesStore(state => state.reducedMotion);
  const systemMotion = useMemo(() => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"), []);

  useLayoutEffect(() => {
    if (!head) return;
    if (previousHair.current !== undefined && previousHair.current !== hair) {
      const view = useCharacterPreviewStore.getState();
      if ((creator || view.camera === "Hair") && !view.emote && !view.insideCar && !paused
        && !reducedMotion && !systemMotion?.matches) {
        progress.current = 0;
        invalidate();
      }
    }
    previousHair.current = hair;
  }, [head, hair, creator, paused, reducedMotion, systemMotion, invalidate]);

  // Remove our offset before the mixer updates its pose, including idle frames
  // where the mixer's head track does not write a value.
  useFrame(() => {
    if (!applied.current) return;
    applied.current.quaternion.multiply(offset.invert());
    applied.current = null;
  }, -2);

  useFrame((_, delta) => {
    if (!head || progress.current >= 1) return;
    const view = useCharacterPreviewStore.getState();
    if (paused || reducedMotion || systemMotion?.matches || view.insideCar || view.emote || (!creator && view.camera !== "Hair")) {
      progress.current = 1;
      return;
    }
    const phase = progress.current = Math.min(1, progress.current + Math.min(delta, .07) / .72);
    const turn = Math.sin(Math.PI * phase) ** 2;
    offset.setFromEuler(angles.set(-.025 * turn, .19 * turn, -.055 * turn));
    head.quaternion.multiply(offset);
    applied.current = head;
    head.updateMatrixWorld(true);
    invalidate();
  }, -.05);

  return null;
}
