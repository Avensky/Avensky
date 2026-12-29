import { prepareRoadFinish } from "./debrand";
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
  useLayoutEffect(() => {
    if(root)return prepareRoadFinish(root);
  },[root,model,rig]);
  const plate = useRef<ReturnType<typeof mountLicensePlate>>(undefined);
  useLayoutEffect(() => {
    const state = plate;
    return () => { state.current?.dispose(); state.current = undefined; };
  }, [root, model, rig]);
  useLayoutEffect(() => {
    if (!root) return;
    const style = { plateText, plateColor, plateInk };
    if (!plate.current) plate.current = mountLicensePlate(root, model, style);
    else if (!plate.current.update(style)) {
      plate.current.dispose();
      plate.current = undefined;
    }
    invalidate();
  }, [root, model, plateText, plateColor, plateInk, rig, invalidate]);
  useLayoutEffect(() => {
    if (!root || !rig || trunkProp !== "blue-bottle") return;
    const release = mountGarageCargo(root, model, trunkProp, bottleStyle);
    invalidate();
    return release;
  }, [root, model, trunkProp, rig, invalidate, bottleStyle]);
  const panels = useRef<ReturnType<typeof mountWorkshopPaint>>(undefined);
  const print = useRef<ReturnType<typeof mountGarageWrap>>(undefined);
  const fitted = useRef<string>("");
  const coat = model === "camaro" && !!appearance?.body && appearance.body !== "factory";
  useLayoutEffect(() => {
    if (!root) return;
    const next = mountWorkshopPaint(root, model, invalidate);
    panels.current = next;
    return () => {
      print.current?.dispose();
      print.current = undefined;
      next?.dispose();
      panels.current = undefined;
    };
  }, [root, model, invalidate, rig]);
  useLayoutEffect(() => {
    const shape = [appearance?.coupeBody, appearance?.frontBumper, appearance?.rearBumper,
      appearance?.spoiler, appearance?.exhaust, appearance?.hoodShell, appearance?.hoodVents].join("/");
    const update = () => panels.current?.update(appearance);
    if (shape !== fitted.current && print.current) void print.current.refit(update);
    else void update();
    fitted.current = shape;
    invalidate();
  }, [root, model, appearance, invalidate, rig]);
  useLayoutEffect(() => {
    if (!root) return;
    const layer = mountGarageWrap(root, model, wrap, { studio: true, invalidate, crop: wrapCrop });
    print.current = layer;
    invalidate();
    return () => { layer?.dispose(); print.current = undefined; };
  }, [root, model, wrap, wrapCrop, invalidate, rig, coat]);
  useLayoutEffect(() => {
    if (!root) return;
    const cleanup = applyGarageRims(root, model, rimStyle, rimColor, root, wheels);
    invalidate();
    return cleanup;
  }, [root, model, rimStyle, rimColor, wheels, invalidate, rig]);
  return plate;
}
