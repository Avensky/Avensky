import { sierraFleetCab, usesSierraCab } from "../../vehicles/tools/sierraFleetCab.ts";
import {useWindowTint} from "../../vehicles/cosmetics/useWindowTint";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils, type Group } from "three";
import { assetAvailable } from "../../assets/runtimeAssets";
import { vehicleAssetDefinition } from "../../vehicles/assetCatalog";
import { fleetArt, retainFleetArt, subscribeFleetArt } from "../../vehicles/fleetAssets";
import { FACTORY_APPEARANCE, useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { useCommittedResource } from "../characters/useCommittedResource";
import { prepareGarageFleetVehicle } from "./prepareGarageFleetVehicle";
import { fleetVehicleLayout } from "./fleetVehicleLayout";
import { PreviewContactShadow } from "./PreviewContactShadow";
import { VehicleDragVolume } from "./PreviewTurntable";
import { GarageMaterialization } from "./GarageMaterialization";
import { usePreviewPaint } from "./usePreviewPaint";
import { publishVehicleBrowsePreview } from "./vehicleBrowsePreviewStore";
import { VehicleReferencePreview } from "./VehicleReferencePreview";
import type { VehiclePreviewModel } from "./VehiclePreviewModel";

type PreviewProps = Pick<ComponentProps<typeof VehiclePreviewModel>,
  "children" | "platform" | "model" | "driver" | "onSettled" | "onDriverFit" | "allowDriver" | "summon" | "reducedMotion" | "active">;
type FleetArt = NonNullable<ReturnType<typeof fleetArt>>;

/** Browse with a coherent cached exterior, then promote only this visible car
 * to its near LOD. The tiny traffic seeds are not showroom-quality surfaces. */
export function FleetVehiclePreview(props: PreviewProps) {
  const { model, active = true } = props;
  const snapshot = useCallback(() => {
    const art = fleetArt(model, "near");
    return art?.tier === "medium" || art?.tier === "near" ? art : undefined;
  }, [model]);
  const art = useSyncExternalStore(subscribeFleetArt, snapshot, snapshot);
  useEffect(() => {
    const path = vehicleAssetDefinition(model).lods.near;
    if (!active || !path || !assetAvailable(path)) return;
    // A quick run through the catalog should never queue a model per tap.
    let release: (() => void) | undefined;
    const timer = window.setTimeout(() => { release = retainFleetArt(model, "near"); }, 100);
    return () => { window.clearTimeout(timer); release?.(); };
  }, [active, model]);
  return art ? <FleetPreviewObject key={model} {...props} art={art} /> : <VehicleReferencePreview {...props} />;
}

function FleetPreviewObject({ art, children, platform, model, driver, onSettled, onDriverFit,
  allowDriver = true, summon = false, reducedMotion = false, active = true }: PreviewProps & { art: FleetArt }) {
  const invalidate = useThree(state => state.invalidate);
  const appearance = useHeroLoadouts(state => state.draft?.vehicle === model ? state.draft.appearance : state.loadouts[model]) ?? FACTORY_APPEARANCE;
  const {tone} = useWindowTint(model);
  const singleCab = usesSierraCab(model, appearance.roofStyle);
  const create = useCallback(() => prepareGarageFleetVehicle(
    singleCab ? sierraFleetCab(art.scene) : art.scene, model, tone), [art.scene, model, tone, singleCab]);
  const prepared = useCommittedResource(create);
  const layout = useMemo(() => fleetVehicleLayout(art.scene, model, platform), [art.scene, model, platform]);
  const { bounds, display, showroomBounds } = layout;
  const painted = usePreviewPaint();
  const driverReady = usePreviewPaint(Boolean(driver && allowDriver));
  const revealRoot = useRef<Group>(null), progress = useRef(0);
  const [materializing, setMaterializing] = useState(summon);
  const reveal = materializing && !reducedMotion;
  useLayoutEffect(() => {
    prepared?.paint(appearance);
    invalidate();
  }, [prepared, appearance, active, invalidate]);
  useLayoutEffect(() => {
    if (prepared && painted) onSettled?.(model);
  }, [prepared, painted, model, onSettled]);
  useLayoutEffect(() => {
    if (prepared && painted && active && !reveal) return publishVehicleBrowsePreview(model);
  }, [prepared, painted, active, reveal, model]);
  useLayoutEffect(() => {
    if (prepared && driver && allowDriver && driverReady) onDriverFit(layout.driver);
  }, [prepared, driver, allowDriver, driverReady, onDriverFit, layout]);
  useFrame((_, delta) => {
    if (!active || !materializing || !revealRoot.current) return;
    progress.current = reducedMotion ? 1 : Math.min(1, progress.current + Math.min(.075, delta) / .8);
    revealRoot.current.scale.setScalar(Math.max(.001, MathUtils.smoothstep(progress.current, .14, .82)));
    if (progress.current === 1) setMaterializing(false);
    else invalidate();
  }, -.8);
  if (!prepared) return null;
  return <>
    {active && painted && !reveal && children}
    <group ref={revealRoot} scale={reveal ? .001 : 1} visible={active} name="fleet-vehicle-preview" userData={{ model, tier: art.tier }}>
      <PreviewContactShadow footprint={display.footprint} offset={display.shadowOffset} />
      <group position={display.position} scale={display.scale} name="selection-vehicle-glb" userData={{ model, showroomBounds }}>
        {active && <primitive object={prepared.root} dispose={null} />}
        {active && <VehicleDragVolume bounds={bounds} />}
      </group>
    </group>
    {active && reveal && <GarageMaterialization subject="vehicle" progress={progress} footprint={display.footprint} offset={display.shadowOffset} />}
  </>;
}
