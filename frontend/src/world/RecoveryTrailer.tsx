import { useFrame } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import type { InstancedMesh } from "three";
import { useFleetPoseReader } from "../hooks/usePhysicsInterpolator";
import { useUIStore } from "../store/menus/uiStore";
import { useConnectionView } from "../store/session/networkViews";
import { writeInstanceMatrix } from "../vehicles/writeInstanceMatrix";
import { recoveryTrailerModel, trailerAxles } from "./recoveryTrailerModel";
import { RecoveryTrailerPose } from "./recoveryTrailerPose";

const sides = [-1,1];

// Deck cargo and articulation both come from the same snapshot. Player cars
// continue through SocketCar/RemoteFleet with their own paint and wheel pose.
export const RecoveryTrailer = memo(function RecoveryTrailer({ players }: { players: readonly string[] }) {
  const body = useRef<InstancedMesh>(null), wheels = useRef<InstancedMesh>(null);
  const bareBody = useRef<InstancedMesh>(null);
  const receiver = useRef<InstancedMesh>(null);
  const poseFor = useFleetPoseReader();
  const model = useMemo(() => recoveryTrailerModel(), []);
  const rigs = useMemo(() => players.map(player => ({ player, pose: new RecoveryTrailerPose() })), [players]);
  useEffect(() => () => { model.body.dispose(); model.bareDeck.dispose(); model.wheel.dispose(); model.receiver.dispose(); }, [model]);
  useFrame(({camera}) => {
    const covered = body.current, bare = bareBody.current, tires = wheels.current, bars = receiver.current;
    if (!covered || !bare || !tires || !bars) return;
    const local = useConnectionView.getState().playerId;
    const selecting = useUIStore.getState().overlay === "vehicle_select";
    covered.count = bare.count = tires.count = bars.count = 0;
    let coveredChanged = false, bareChanged = false, wheelsChanged = false, barsChanged = false;
    for (const {player,pose} of rigs) {
      if (selecting && player===local) continue;
      const truck = poseFor(player);
      if (truck?.vehicle_id!=="sierra" || !truck.trailer) continue;
      const [x,y,z] = truck.position, eye = camera.position;
      if (player!==local && (x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2>160**2) continue;
      const matrix = pose.update(truck.position, truck.rotation, truck.trailer);
      if (writeInstanceMatrix(bars,bars.count++,pose.receiver)) barsChanged = true;
      if (truck.trailer_owner) {
        if (writeInstanceMatrix(bare,bare.count++,matrix)) bareChanged = true;
      } else if (writeInstanceMatrix(covered,covered.count++,matrix)) coveredChanged = true;
      for (const axle of trailerAxles) for (const side of sides) {
        if (writeInstanceMatrix(tires,tires.count++,pose.wheel(side,axle))) wheelsChanged = true;
      }
    }
    covered.visible = covered.count > 0;
    bare.visible = bare.count > 0;
    bars.visible = tires.visible = bars.count > 0;
    if (barsChanged) bars.instanceMatrix.needsUpdate = true;
    if (coveredChanged) covered.instanceMatrix.needsUpdate = true;
    if (bareChanged) bare.instanceMatrix.needsUpdate = true;
    if (wheelsChanged) tires.instanceMatrix.needsUpdate = true;
  });
  return <>
    <instancedMesh name="Recovery flatbeds" ref={body} args={[model.body,undefined,players.length]} count={0} frustumCulled={false}>
      <meshStandardMaterial vertexColors roughness={.77}/>
    </instancedMesh>
    <instancedMesh name="Player vehicle flatbeds" ref={bareBody} args={[model.bareDeck,undefined,players.length]} count={0} frustumCulled={false}>
      <meshStandardMaterial vertexColors roughness={.77}/>
    </instancedMesh>
    <instancedMesh name="Flatbed tandem wheels" ref={wheels} args={[model.wheel,undefined,players.length*4]} count={0} frustumCulled={false}>
      <meshStandardMaterial vertexColors roughness={.68}/>
    </instancedMesh>
    <instancedMesh name="Sierra receiver bars" ref={receiver} args={[model.receiver,undefined,players.length]} count={0} frustumCulled={false}>
      <meshStandardMaterial vertexColors roughness={.62}/>
    </instancedMesh>
  </>;
});
