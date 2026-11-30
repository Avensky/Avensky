import { useFrame } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { Euler, MathUtils, Quaternion, type Object3D } from "three";

export function HairstylePreviewTurn({ root, progress }: { root: Object3D; progress: { current: number } }) {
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
    if (!head || !progress.current) return;
    const turn = MathUtils.smootherstep(progress.current, 0, 1);
    offset.setFromEuler(angles.set(-.045 * turn, .27 * turn, -.065 * turn));
    head.quaternion.multiply(offset);
    applied.current = head;
    head.updateMatrixWorld(true);
  }, -.05);

  return null;
}
