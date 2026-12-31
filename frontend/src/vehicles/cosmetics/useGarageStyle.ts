import { usePlayerPlate } from "./usePlayerPlate";
import { displayPlate } from "./plateStyle";
import { useKits } from "../nitrousInventory.ts";
import { mountLicensePlate } from "./licensePlate";
import { mountGarageCargo } from "./garageCargo";
import { mountWorkshopPaint } from "./panelFinish";
import { useLayoutEffect, useRef } from "react";
import type { Object3D } from "three";
import type { HeroAppearance } from "./heroLoadouts";
import { applyGarageRims } from "./garageRims";
import { mountGarageWrap } from "./garageWrap";

/** Separate lifetimes keep a rim edit from downloading or rebuilding a print
 * and preserve the existing paint/finish effect. Rebind after a rig rebuild. */
export function useGarageStyle(root: Object3D | undefined, model: string,
  appearance: HeroAppearance | undefined, invalidate: () => void, rig?: unknown) {
  const { wheels, wrap, wrapCrop, rimStyle, rimColor, trunkProp, plateText, plateColor, plateInk } = appearance ?? {};
  const bottleStyle = useKits(s => s[model]?.style);
  const registration = usePlayerPlate();
  const plate = useRef<ReturnType<typeof mountLicensePlate>>(undefined);
  useLayoutEffect(() => {
    const state = plate;
    return () => { state.current?.dispose(); state.current = undefined; };
  }, [root, model, rig]);
  useLayoutEffect(() => {
    if (!root) return;
    const style = displayPlate({ plateText, plateColor, plateInk }, registration);
    if (!plate.current) plate.current = mountLicensePlate(root, model, style, false, "garage");
    else if (!plate.current.update(style)) {
      plate.current.dispose();
      plate.current = undefined;
    }
    invalidate();
  }, [root, model, plateText, plateColor, plateInk, registration, rig, invalidate]);
  useLayoutEffect(() => {
    if (!root || !rig || trunkProp !== "blue-bottle") return;
    const release = mountGarageCargo(root, model, trunkProp, bottleStyle);
    invalidate();
    return release;
  }, [root, model, trunkProp, rig, invalidate, bottleStyle]);
  const panels = useRef<ReturnType<typeof mountWorkshopPaint>>(undefined);
  // The side wrap borrows the current shell's UVs. Release it before
  // replacing the underlying geometry, including during a rig teardown.
  const wrapCleanup = useRef<(() => void) | undefined>(undefined);
  const sierraShell = model === "sierra" ?
    [appearance?.roofStyle, appearance?.hoodShell, appearance?.hoodVents, appearance?.trailKit].join("/") : "";
  const coat = model === "camaro" && !!appearance?.body && appearance.body !== "factory";
  useLayoutEffect(() => {
    if (!root) return;
    const next = mountWorkshopPaint(root, model, invalidate);
    panels.current = next;
    return () => {
      wrapCleanup.current?.();
      wrapCleanup.current = undefined;
      next?.dispose();
      panels.current = undefined;
    };
  }, [root, model, invalidate, rig]);
  useLayoutEffect(() => {
    void panels.current?.update(appearance);
    invalidate();
  }, [root, model, appearance, invalidate, rig]);
  useLayoutEffect(() => {
    if (!root) return;
    const layer = mountGarageWrap(root, model, wrap, { studio: true, invalidate, crop: wrapCrop });
    wrapCleanup.current = layer?.dispose;
    invalidate();
    return () => {
      wrapCleanup.current?.();
      wrapCleanup.current = undefined;
    };
  }, [root, model, wrap, wrapCrop, invalidate, rig, coat, sierraShell]);
  useLayoutEffect(() => {
    if (!root) return;
    const cleanup = applyGarageRims(root, model, rimStyle, rimColor, root, wheels);
    invalidate();
    return cleanup;
  }, [root, model, rimStyle, rimColor, wheels, invalidate, rig]);
  return plate;
}
