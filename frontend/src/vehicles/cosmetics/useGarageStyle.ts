import { mountGarageCargo } from "./garageCargo";
import { mountPanelPaint } from "./panelFinish";
import { useLayoutEffect, useRef } from "react";
import type { Object3D } from "three";
import type { HeroAppearance } from "./heroLoadouts";
import { applyGarageRims } from "./garageRims";
import { mountGarageWrap } from "./garageWrap";

/** Separate lifetimes keep a rim edit from downloading or rebuilding a print
 * and preserve the existing paint/finish effect. Rebind after a rig rebuild. */
export function useGarageStyle(root: Object3D | undefined, model: string,
  appearance: HeroAppearance | undefined, invalidate: () => void, rig?: unknown) {
  const { wrap, rimStyle, rimColor, trunkProp } = appearance ?? {};
  useLayoutEffect(() => {
    if (!root || !rig || trunkProp !== "blue-bottle") return;
    const release = mountGarageCargo(root, model, trunkProp);
    invalidate();
    return release;
  }, [root, model, trunkProp, rig, invalidate]);
  const panels = useRef<ReturnType<typeof mountPanelPaint>>(undefined);
  const coat = model === "camaro" && !!appearance?.body && appearance.body !== "factory";
  useLayoutEffect(() => {
    if (!root) return;
    const next = mountPanelPaint(root, model, invalidate);
    panels.current = next;
    return () => { next?.dispose(); panels.current = undefined; };
  }, [root, model, invalidate, rig]);
  useLayoutEffect(() => {
    void panels.current?.update(appearance);
    invalidate();
  }, [root, model, appearance, invalidate, rig]);
  useLayoutEffect(() => {
    if (!root) return;
    const layer = mountGarageWrap(root, model, wrap, { studio: true, invalidate });
    invalidate();
    return layer?.dispose;
  }, [root, model, wrap, invalidate, rig, coat]);
  useLayoutEffect(() => {
    if (!root) return;
    const cleanup = applyGarageRims(root, model, rimStyle, rimColor);
    invalidate();
    return cleanup;
  }, [root, model, rimStyle, rimColor, invalidate, rig]);
}
