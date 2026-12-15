import { useLayoutEffect } from "react";
import type { Object3D } from "three";
import type { HeroAppearance } from "./heroLoadouts";
import { applyGarageRims } from "./garageRims";
import { mountGarageWrap } from "./garageWrap";

/** Separate lifetimes keep a rim edit from downloading or rebuilding a print
 * and preserve the existing paint/finish effect. Rebind after a rig rebuild. */
export function useGarageStyle(root: Object3D | undefined, model: string,
  appearance: HeroAppearance | undefined, invalidate: () => void, rig?: unknown) {
  const { wrap, rimStyle, rimColor } = appearance ?? {};
  useLayoutEffect(() => {
    if (!root) return;
    const layer = mountGarageWrap(root, model, wrap, { studio: true, invalidate });
    invalidate();
    return layer?.dispose;
  }, [root, model, wrap, invalidate, rig]);
  useLayoutEffect(() => {
    if (!root) return;
    const cleanup = applyGarageRims(root, model, rimStyle, rimColor);
    invalidate();
    return cleanup;
  }, [root, model, rimStyle, rimColor, invalidate, rig]);
}
