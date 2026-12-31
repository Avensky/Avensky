import { useShallow } from "zustand/react/shallow";
import {RoadHeadlights} from './RoadHeadlights';
import {NitrousPurge} from "./NitrousPurge";
import {NitrousExhaust} from './NitrousExhaust';
import {ExteriorMarkers} from "./ExteriorMarkers";
import { useConnectionView, useMotionView } from "../store/session/networkViews";
import { RemoteFleet, VehicleExterior } from "./RemoteFleet";
import type { FleetDetail } from "./fleetDetail";
import { GameplayDrivers } from "./GameplayDrivers";
import { vehicleAsset } from "../worldBuilder/vehicles/vehicleCatalog";
import { useUIStore } from "../store/menus/uiStore";
import { useSelectionStore } from "../store/selection/selectionStore";
import {useAlphaStore} from '../store/alpha/alphaStore';
import { Suspense, memo, useMemo, useRef } from "react";
import type { Group } from "three";
import { useFrame } from "@react-three/fiber";
import { useVehiclePhysicsInterpolator } from "../hooks/usePhysicsInterpolator";
import type { ReactNode } from "react";
import { HubTransitionVehicle } from "../game/hub/HubTransitionVehicle";
import { supportsHubTransition, useHubTransitionStore } from "../game/hub/hubTransitionStore";


import { useWorldStore } from "../store/world/worldStore";
import {
  useRenderSettingsStore,
  type VisualMode,
} from "../store/presentation/renderSettingsStore";
import { ColliderVehicle } from "./ColliderVehicle";
import { AssetBoundary } from "../components/debugger/AssetBoundary";

import { createRosterSelector, type RosterEntity } from "./rosterSelector";
import { Ae86 } from "./Ae86";
import { SocketCar } from "./SocketCar";
import { Cx30 } from "./Cx30";
import { Brz } from "./Brz";
import { Camaro } from "./Camaro";
import { Supra } from "./Supra";
import { Tank } from "./Tank";
import {NavalVessel} from './NavalVessel';
import { VehiclePresentation } from "./VehicleReadiness";
import { ae86Edition } from "./ae86Installed";
import { canonicalVehicleId } from "./vehicleIdentity";
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets";
import { stagingTestVehicle } from "./stagingTestVehicles";
import { StagingTestVehicleModel } from "./StagingTestVehicleModel";

function hasAe86Lighting(vehicle: RosterEntity["vehicle_id"]) {
  const id = canonicalVehicleId(vehicle);
  return id === "ae86" || Boolean(ae86Edition(id));
}

function VehicleFallback({
  entity,
  loading = false,
}: {
  entity: RosterEntity;
  loading?: boolean;
}) {
  const root = useRef<Group | null>(null);
  const { getInterpolated } = useVehiclePhysicsInterpolator(entity.id);
  useFrame(() => {
    const pose = getInterpolated(entity.id);
    if (!root.current || !pose) return;
    root.current.position.fromArray(pose.position);
    root.current.quaternion.fromArray(pose.rotation);
  });
  const team = String(entity.team ?? "").toLowerCase();
  const color = loading ? "#334155" : team === "red" ? "#7f1d1d" : "#1e3a8a";

  return (
    <group name={`vehicle-fallback-${entity.id}`} ref={root}>
      <mesh position={[0, 0.35, 0]}>
        <boxGeometry args={[1.8, 0.7, 4.2]} />
        <meshStandardMaterial color={color} roughness={0.8} />
      </mesh>
    </group>
  );
}

function NetworkVehicle({
  entity,
  mode,
}: {
  entity: RosterEntity;
  mode: VisualMode;
}) {
  if (mode === "hidden") return <VehiclePresentation entityId={entity.id} vehicleId={canonicalVehicleId(entity.vehicle_id)} allowEmpty />;
  if (mode === "collider" || mode === "geometry") {
    return <VehiclePresentation entityId={entity.id} vehicleId={canonicalVehicleId(entity.vehicle_id)}>{entity.collider ? (
      <ColliderVehicle
        id={entity.id}
        shape={entity.collider}
        solid={mode === "geometry"}
      />
    ) : (
      <VehicleFallback entity={entity} loading />
    )}</VehiclePresentation>;
  }
  return (
    <>
      <GlbVehicle entity={entity} />
      {mode === "hybrid" && entity.collider && (
        <ColliderVehicle id={entity.id} shape={entity.collider} />
      )}
    </>
  );
}

function GlbVehicle({ entity, fallbackTier }: { entity: RosterEntity; fallbackTier?: FleetDetail }) {
  const vehicleId = canonicalVehicleId(entity.vehicle_id);

  let model: ReactNode;

  // Finish in-flight legacy sessions with the hero while preserving the
  // server's presentation identity for acknowledgement and handoff.
  const modelId = ae86Edition(vehicleId) ? "ae86" : vehicleId;
  switch (modelId) {
    case "enforcer":
    case "interceptor":
    case "charger70":
    case "skyline34":
    case "timecar":
    case "sierra":
    case "fortuner":
    case "landcruiser":
    case "mini":
      model = <SocketCar entityId={entity.id} model={modelId} />;
      break;

    case "cx30":
      model = <Cx30 entityId={entity.id} />;
      break;
    case "ae86":
      model = <Ae86 entityId={entity.id} ae86Lights={entity.ae86Lights} />;
      break;

    case "brz":
      model = <Brz entityId={entity.id} />;
      break;

    case "camaro":
      model = <Camaro entityId={entity.id} />;
      break;

    case "supra":
      model = <Supra entityId={entity.id} />;
      break;

    case "tank":
      model = <Tank entityId={entity.id} />;
      break;

    case "hawaii-rescue":
      model = <NavalVessel entityId={entity.id}/>;
      break;
    case "louisiana":
      model = <NavalVessel entityId={entity.id} model="louisiana"/>;
      break;

    default: {
      const testVehicle = stagingTestVehicle(vehicleId);
      if (!stagingAssetsEnabled || !testVehicle || !assetAvailable(testVehicle.url)) {
        return <VehicleFallback entity={entity} />;
      }
      model = <StagingTestVehicleModel entityId={entity.id} vehicle={testVehicle} />;
    }
  }

  const loading = stagingTestVehicle(vehicleId)
    ? <VehicleFallback entity={entity} loading/>
    : <VehicleExterior entity={{...entity,vehicle_id:vehicleId}} tier={fallbackTier}/>;
  const unavailable = <VehiclePresentation entityId={entity.id} vehicleId={vehicleId} state="failed">{loading}</VehiclePresentation>;
  return <AssetBoundary resetKey={vehicleId} fallback={unavailable}><Suspense fallback={loading}>
    <VehiclePresentation entityId={entity.id} vehicleId={vehicleId}>{model}</VehiclePresentation>
  </Suspense></AssetBoundary>;
}

export const VehicleRoster = memo(function VehicleRoster() {
  const mode = useWorldStore((s) => s.mode);
  const overlay=useUIStore(s=>s.overlay);
  const local=useConnectionView(s => s.playerId);
  const preview=useSelectionStore(s=>s.getSelectedVehicle().id);
  const previewHero=useAlphaStore(s=>s.previewHero);
  const previewVehicle=previewHero==='hawaii-rescue'||previewHero==='louisiana'?previewHero:preview;
  const overrides = useRenderSettingsStore((s) => s.vehicleOverrides);
  const selectRoster = useMemo(() => createRosterSelector(hasAe86Lighting), []);
  const entities = useMotionView(selectRoster);
  const lampsEnabled=useRenderSettingsStore(s=>s.vehicleLights);
  // Use the same asset as GlbVehicle even when the snapshot says Scion FR-S.
  // Resolve aliases on roster changes, outside the per-frame lighting loops.
  const lampCars = useMemo(() => entities
    .filter(e => ['glb','hybrid'].includes(overrides[e.id] ?? mode))
    .map(car => {
      const id = canonicalVehicleId(car.vehicle_id);
      // A saved edition can be wearing its original donor ID while the
      // actual rig (and both moving lenses) are the installed AE86.
      const model = ae86Edition(id) ? "ae86" : id;
      return model === car.vehicle_id ? car : { ...car, vehicle_id: model };
    }), [entities, overrides, mode]);
  const passengers = useMotionView(useShallow(state =>
    (state.snapshot?.entities ?? []).flatMap(entity => entity.paddle_crew ? [entity.paddle_crew[0]] :
      entity.bus_riders?.map(([guest]) => guest) ?? [])));
  const occupiedCars = useMemo(() => lampCars.filter(car => !passengers.includes(car.id) && car.vehicle_id !== "stage-city-bus"
    && (overlay !== "vehicle_select" || car.id !== local)), [lampCars, passengers, overlay, local]);
  const transitions = useHubTransitionStore(state => state.transitions);
  const preparing = useHubTransitionStore(state => state.preparing ?? state.awaiting);
  const transitionCars = entities.filter(entity => supportsHubTransition(entity.vehicle_id) && !passengers.includes(entity.id)
    && (transitions[entity.id] || preparing?.actorId === entity.id));

  const driver = lampCars.find(car=>car.id===local);
  const {regular,remote}=useMemo(()=>{
    const regular:RosterEntity[]=[],remote:RosterEntity[]=[];
    for(const entity of entities){
      if (transitions[entity.id] && supportsHubTransition(entity.vehicle_id)) continue;
      if(entity.id!==local && (overrides[entity.id]??mode)==='glb' && vehicleAsset(entity.vehicle_id??''))remote.push(entity);
      else regular.push(entity);
    }
    return {regular,remote};
  },[entities,local,mode,overrides,transitions]);
  return (
    <group name="network-vehicle-roster">
      {lampCars.length>0 && <><ExteriorMarkers cars={lampCars}/><NitrousExhaust cars={lampCars}/><NitrousPurge cars={lampCars}/></>}
      {lampsEnabled && driver && <RoadHeadlights car={driver}/>}
      {!!remote.length && <RemoteFleet cars={remote} DetailedVehicle={overlay === "vehicle_select" ? undefined : GlbVehicle}/>}
      {!!occupiedCars.length && <GameplayDrivers cars={occupiedCars}/>}
      {transitionCars.map(entity => <HubTransitionVehicle key={entity.id} entity={entity}
        model={entity.vehicle_id as "brz" | "camaro"} active={Boolean(transitions[entity.id])} />)}
      {regular.map((entity) => (
        <NetworkVehicle
          key={entity.id}
          entity={overlay === "vehicle_select" && entity.id === local ? {...entity,vehicle_id:previewVehicle} : entity}
          mode={overlay === "vehicle_select" && entity.id === local ? "glb" : overrides[entity.id] ?? mode}
        />
      ))}
    </group>
  );
});

export default VehicleRoster;
