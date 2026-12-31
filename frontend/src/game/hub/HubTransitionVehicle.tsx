import { DrivingCoast } from "../../vehicles/CoastExterior";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, Vector3 } from "three";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { useVehiclePhysicsInterpolator } from "../../hooks/usePhysicsInterpolator";
import { snapshotEntity, useNetworkStore } from "../../store/session/networkStore";
import { vehicleModelUrl } from "../../vehicles/assetCatalog";
import { VehicleExterior } from "../../vehicles/RemoteFleet";
import type { RosterEntity } from "../../vehicles/rosterSelector";
import { modelOffset } from "../../vehicles/tools/roadLamps";
import { useLiveAppearance } from "../../vehicles/cosmetics/useLiveAppearance";
import { useCommittedResource } from "../characters/useCommittedResource";
import { createHubVehicleRig, registerHubVehicleRig } from "./hubVehicleRig";
import { hubTransitionAssetPending, hubTransitionAssetReady, useHubTransitionStore } from "./hubTransitionStore";

function ReadyVehicle({ entity, model }: { entity: RosterEntity; model: "brz" | "camaro" }) {
  const { scene } = useAssetGLTF(vehicleModelUrl(model));
  const create = useCallback(() => createHubVehicleRig(scene, model), [scene, model]);
  const rig = useCommittedResource(create);
  const body = useRef<Group>(null);
  const visual = useRef<Group>(null);
  const offset = useRef(new Vector3());
  const { getInterpolated } = useVehiclePhysicsInterpolator(entity.id);
  useLiveAppearance(visual, model, entity.id);
  useLayoutEffect(() => {
    if (!rig || !rig.door(1) || !rig.door(-1)) return;
    const release = registerHubVehicleRig(entity.id, rig);
    hubTransitionAssetReady(entity.id, "vehicle");
    return () => { hubTransitionAssetPending(entity.id, "vehicle"); release(); };
  }, [rig, entity.id]);
  useFrame(() => {
    if (!body.current || !visual.current) return;
    const transition = useHubTransitionStore.getState().transitions[entity.id];
    const network = useNetworkStore.getState();
    const pose = getInterpolated(entity.id) ?? snapshotEntity(network.snapshot, entity.id);
    // The follow target begins inside this cabin. Only its local active car
    // is exempt; observed cars and ordinary parked vehicles still obstruct.
    body.current.userData.cameraIgnore = Boolean(transition && entity.id === network.playerId);
    body.current.visible = Boolean(transition && pose);
    if (!pose) return;
    body.current.position.fromArray(pose.position);
    body.current.quaternion.fromArray(pose.rotation);
    visual.current.position.copy(modelOffset(entity, offset.current));
    body.current.updateWorldMatrix(true, true);
  }, -1.5); // Publish the exemption and body transform before HubCamera (-1).
  return <group ref={body} name={`hub-transition-car-${entity.id}`} visible={false}>
    <group ref={visual}>{rig && <primitive object={rig.root} dispose={null} />}</group>
    {model === "brz" && rig && <DrivingCoast entityId={entity.id} stock={rig.root} hinges={rig.hinges}/>}

  </group>;
}

function FailedVehicle({ entity, model, active }: { entity: RosterEntity; model: "brz" | "camaro"; active: boolean }) {
  // A failed attempt may settle locally, but the next explicit interaction
  // must be able to retry a transient download/decode failure.
  useEffect(() => () => useAssetGLTF.clear(vehicleModelUrl(model)), [model]);
  return active ? <VehicleExterior entity={entity} /> : null;
}

/** Temporarily promotes an observed instanced car to its real articulated GLB. */
export function HubTransitionVehicle({ entity, model, active }: {
  entity: RosterEntity; model: "brz" | "camaro"; active: boolean;
}) {
  const fallback = active ? <VehicleExterior entity={entity} /> : null;
  return <AssetBoundary fallback={<FailedVehicle entity={entity} model={model} active={active} />}><Suspense fallback={fallback}>
    <ReadyVehicle entity={entity} model={model} />
  </Suspense></AssetBoundary>;
}
