import { useFrame } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { Euler, MathUtils, Quaternion, type Object3D } from "three";
import { HAIRSTYLE_GESTURES, type HairstyleTurn } from "./useHairstylePreviewTurn";

export function HairstylePreviewTurn({ root, turn }: { root: Object3D; turn: { current: HairstyleTurn } }) {
  const head = useMemo(() => root.getObjectByName("head"), [root]);
  const applied = useRef<Object3D | null>(null);
  const offset = useMemo(() => new Quaternion(), []);
  const angles = useMemo(() => new Euler(), []);

  const clearOffset = useCallback(() => {
    if (!applied.current) return;
    applied.current.quaternion.multiply(offset.invert());
    applied.current = null;
  }, [offset]);

  useLayoutEffect(() => clearOffset, [head, clearOffset]);

  // Remove the additive turn before the mixer updates its head tracks.
  useFrame(clearOffset, -2);
  useFrame(() => {
    const { progress, gesture } = turn.current;
    if (!head || !progress) return;
    const weight = MathUtils.smootherstep(progress, 0, 1);
    const [pitch, yaw, roll] = HAIRSTYLE_GESTURES[gesture].angles;
    offset.setFromEuler(angles.set(pitch * weight, yaw * weight, roll * weight));
    head.quaternion.multiply(offset);
    applied.current = head;
    head.updateMatrixWorld(true);
  }, -.05);

  return null;
}
