import { useFrame } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import { Object3D, type InstancedMesh } from "three";
import { useFleetPoseReader } from "../hooks/usePhysicsInterpolator";
import { useUIStore } from "../store/menus/uiStore";
import { useDispatchStore } from "../store/missions/dispatchStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { RecoveryTrailer } from "./RecoveryTrailer";
import { useShallow } from "zustand/react/shallow";
import { useConnectionView, useMotionView } from "../store/session/networkViews";
import { useWorldStore } from "../store/world/worldStore";
import { writeInstanceMatrix } from "../vehicles/writeInstanceMatrix";
import { bedManifest, freightModel, sharedLoadLimit, type LoadKind } from "./freightModel";
import { dockMarkings, yardAtlas, yardMarkings } from "./yardMarkings";

const YardPaint = memo(function YardPaint() {
  const map = useMemo(() => yardAtlas(), []);
  const geometry = useMemo(() => yardMarkings(), []);
  useEffect(() => () => { geometry.dispose(); map?.dispose(); }, [map, geometry]);
  return <mesh name="Harbor tow yard signs and lines" geometry={geometry}>
    <meshBasicMaterial map={map} vertexColors toneMapped={false} polygonOffset polygonOffsetFactor={-1}/>
  </mesh>;
});

function ParkingGuide({ position, width, length, reverse, ready }: {
  position: [number, number, number]; width: number; length: number; reverse: boolean; ready: boolean;
}) {
  const geometry = useMemo(() => dockMarkings(width,length,reverse), [width,length,reverse]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh name="Dispatch parking guide" geometry={geometry} position={position}>
    <meshBasicMaterial color={ready ? "#70ffc0" : "#ffbc37"} toneMapped={false} polygonOffset polygonOffsetFactor={-2}/>
  </mesh>;
}

// Loads use the exact pose shared with SocketCar and RemoteFleet. Only their
// identities travel on the slower dispatch channel, never their transforms.
function BedLoads({ kind, players }: { kind: LoadKind; players: string[] }) {
  const mesh = useRef<InstancedMesh>(null);
  const poseFor = useFleetPoseReader();
  const scratch = useMemo(() => new Object3D(), []);
  const geometry = useMemo(() => freightModel(kind), [kind]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({camera}) => {
    const batch = mesh.current;
    if (!batch) return;
    const { vehicleOverrides } = useRenderSettingsStore.getState(), mode = useWorldStore.getState().mode;
    const local = useConnectionView.getState().playerId;
    let changed = false;
    batch.count = 0;
    for (const player of players) {
      const visual = vehicleOverrides[player] ?? mode;
      if (visual !== "glb" && visual !== "hybrid") continue;
      if (player === local && useUIStore.getState().overlay === "vehicle_select") continue;
      const pose = poseFor(player);
      if (pose?.vehicle_id !== "sierra") continue;
      scratch.position.fromArray(pose.position);
      if (player !== local && scratch.position.distanceToSquared(camera.position) > 140*140) continue;
      scratch.quaternion.fromArray(pose.rotation);
      scratch.updateMatrix();
      if (writeInstanceMatrix(batch,batch.count++,scratch.matrix)) changed = true;
    }
    batch.visible = batch.count > 0;
    if (changed) batch.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh name={`Sierra freight · ${kind}`} ref={mesh} args={[geometry,undefined,sharedLoadLimit+1]} count={0} frustumCulled={false}>
    <meshStandardMaterial vertexColors roughness={.72}/>
  </instancedMesh>;
}

const noTrucks: string[] = [];
function AttachedTrailers() {
  const players = useMotionView(useShallow(s => {
    if (!s.connected || !s.snapshot) return noTrucks;
    let ids: string[] | undefined;
    for (const e of s.snapshot.entities) {
      if (e.vehicle_id === "sierra" && e.trailer) (ids ??= []).push(e.id);
    }
    return ids ?? noTrucks;
  }));
  return players.length ? <RecoveryTrailer players={players}/> : null;
}

export function TowYardScene() {
  const local = useConnectionView(s => s.playerId);
  const board = useDispatchStore(s => s.board);
  const target = useDispatchStore(s => s.target);
  const job = board?.freight.active;
  const offer = board?.freight.offers.find(o => o.id === job?.offer);
  const loads = bedManifest(board,local);
  return <>
    <YardPaint/>
    <AttachedTrailers/>
    {loads.pumps.length > 0 && <BedLoads kind="pumps" players={loads.pumps}/>}
    {loads.cable.length > 0 && <BedLoads kind="cable" players={loads.cable}/>}
    {job && offer && target?.kind === "freight" && <ParkingGuide position={target.position}
      width={job.loaded ? offer.dock.width : 8} length={job.loaded ? offer.dock.length : 10}
      reverse={job.loaded} ready={job.loaded ? job.can_deliver : job.can_load}/>}
    {target?.kind === "yard" && <ParkingGuide position={target.position} width={5.34} length={10}
      reverse={false} ready={!!(board?.yard.can_reclaim || board?.parking_tow?.active?.can_deliver)}/>}
  </>;
}
