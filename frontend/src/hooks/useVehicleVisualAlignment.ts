import { roadPartNames } from "../vehicles/damage/roadPartFits";
import { plateHolders } from "../vehicles/cosmetics/plateFits";
import { panelMeshNames } from "../vehicles/cosmetics/fleetPanelFits";
import {mountPlateLights} from '../vehicles/tools/plateLights';
import {VehicleFlags} from '../store/input/protocol/inputMasks';
import {prepareLampLenses} from "../vehicles/tools/lampLenses";
import { useConnectionView, useMotionView, type MotionState } from "../store/session/networkViews";
import { useCallback, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { garageSpec, subscribeGarageSpecs } from "../net/garageSpecs";
import { supportsActiveSuspension } from "../net/suspensionKits";
import { fitWheelWells, socketBodyRise } from "../vehicles/tools/wheelWell";
import { useFrame } from "@react-three/fiber";
import type { Group, Object3D } from "three";
import { GARAGE_STATIONS } from "../game/preview/garageStations";
import { BRZ_PEDAL_MESH } from "../vehicles/cockpit/brzPedalGeometry";
import { batchStaticVehicleMeshes } from "../vehicles/tools/staticVehicleBatches";
import { snapshotEntity, useNetworkStore } from "../store/session/networkStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { useVisualAlignmentStore } from "../store/presentation/visualAlignmentStore";
import {
  measureVisualReference,
  solveVisualAlignment,
  type AnchorSpace,
  type VisualReference,
} from "../vehicles/tools/visualAlignment";

export function useVehicleVisualAlignment(
  model: string,
  entityId: string | undefined,
  visual: RefObject<Group | null>,
  wheels: readonly (Object3D | null)[],
  preview = false,
  anchorSpace: AnchorSpace = "collider",
) {
  const localId = useConnectionView(s => s.playerId);
  const id = entityId ?? localId;
  const batches = useRef<{ root: Group; dispose: () => void } | null>(null);
  const localBrz = model === "brz" && !preview && id === localId;
  const prepareBatches = useCallback((root: Group | null) => {
    if (!root || !root.children.length || batches.current?.root === root) return;
    batches.current?.dispose();
    const station = GARAGE_STATIONS[model as keyof typeof GARAGE_STATIONS];
    const steering = station?.kind === "wheel" ? station.steeringParts : undefined;
    const restoreLiners = model === "brz" || model === "camaro" || model === "ae86"
      ? fitWheelWells(root, model) : undefined;
    const prepared = batchStaticVehicleMeshes(root, {
      protectedObjects: wheels,
      // The local BRZ animates the shifter, pedals, brake and center stack in their
      // original meshes. Other cars and garage previews retain normal batching.
      protectedNames: [...(preview ? [] : roadPartNames(model)), ...panelMeshNames(model), ...plateHolders(model).map(h => h.mesh), ...(steering ?? []), ...(localBrz ? [BRZ_PEDAL_MESH, "Mesh117_black1_0",
        "Mesh116_black1_0", "Mesh116_Color_A06_0", "Mesh116__Color_B06_2_0"] : [])],
    });
    batches.current = { root, dispose: () => { prepared.dispose(); restoreLiners?.(); } };
  }, [model, wheels, localBrz, preview]);
  useLayoutEffect(() => {
    prepareBatches(visual.current);
    return () => { batches.current?.dispose(); batches.current = null; };
  }, [prepareBatches, visual]);
  // R3F may attach the owned GLTF primitive after layout effects. Run before
  // useLiveAppearance's first frame so its material ownership covers batches.
  useFrame(() => prepareBatches(visual.current), -100);
  const lampsEnabled=useRenderSettingsStore(s=>s.vehicleLights);
  useLayoutEffect(() => {
    if(!visual.current)return;
    const release=prepareLampLenses(visual.current,model);
    const owned=lampsEnabled && !preview ? mountPlateLights(visual.current) : null;
    const update=(s:MotionState)=>owned?.setNight(Boolean((snapshotEntity(s.snapshot,id)?.vehicle_mask??0)&VehicleFlags.HEADLIGHTS));
    let stop:(()=>void)|undefined;
    if(owned?.count){update(useMotionView.getState());stop=useMotionView.subscribe(update);}
    return ()=>{stop?.();owned?.dispose();release();};
  }, [id,visual,wheels,model,preview,lampsEnabled]);
  const enabled = useRenderSettingsStore((s) => s.autoVehicleAlignment);
  // Use the model's factory calibration even for a remote driver. Never read
  // this device's selected suspension to infer another player's ride height.
  const factory = useSyncExternalStore(subscribeGarageSpecs, () =>
    supportsActiveSuspension(model) ? garageSpec(model) : undefined);
  // Stable scalar metadata prevents this hook from rerendering on every pose.
  const colliderKey = useMotionView((s) => {
    const shape = snapshotEntity(s.snapshot, id)?.collider;
    return shape
      ? JSON.stringify([shape.chassis_offset, shape.nominal_wheel_center_y, shape.wheel_radius])
      : "";
  });
  const reference = useRef<VisualReference | null>(null);
  useLayoutEffect(() => {
    const root = visual.current;
    if (!root || !root.parent || preview) return;
    // Capture even if an older server lacks metadata. Later frames must never
    // turn dynamic suspension travel into a fresh visual-height calibration.
    if (reference.current === null)
      reference.current = measureVisualReference(root.parent, root, wheels);
    const shape = useNetworkStore
      .getState()
      .snapshot?.entities.find((e) => e.id === id)?.collider;
    const result = solveVisualAlignment(reference.current, shape, enabled, factory, anchorSpace);
    if (anchorSpace === 'body') result.offset[1] += socketBodyRise(model);
    root.position.fromArray(result.offset);
    useVisualAlignmentStore.getState().record(id, { ...result, model });
  }, [model, id, visual, wheels, preview, colliderKey, enabled, factory, anchorSpace]);
  useLayoutEffect(
    () => () => {
      useVisualAlignmentStore.getState().remove(id);
    },
    [id],
  );
}
