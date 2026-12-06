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

// Three batches for the entire fleet. Attachment and orientation both come from
// the simulation snapshot, so a stale dispatch poll cannot leave a ghost rig.
export const RecoveryTrailer = memo(function RecoveryTrailer({ players }: { players: readonly string[] }) {
  const body = useRef<InstancedMesh>(null), wheels = useRef<InstancedMesh>(null);
  const receiver = useRef<InstancedMesh>(null);
  const poseFor = useFleetPoseReader();
  const model = useMemo(() => recoveryTrailerModel(), []);
  const rigs = useMemo(() => players.map(player => ({ player, pose: new RecoveryTrailerPose() })), [players]);
  useEffect(() => () => { model.body.dispose(); model.wheel.dispose(); model.receiver.dispose(); }, [model]);
  useFrame(({camera}) => {
    const deck = body.current, tires = wheels.current, bars = receiver.current;
    if (!deck || !tires || !bars) return;
    const local = useConnectionView.getState().playerId;
    const selecting = useUIStore.getState().overlay === "vehicle_select";
    deck.count = tires.count = 0;
    let deckChanged = false, wheelsChanged = false, barsChanged = false;
    for (const {player,pose} of rigs) {
      if (selecting && player===local) continue;
      const truck = poseFor(player);
      if (truck?.vehicle_id!=="sierra" || !truck.trailer) continue;
      const [x,y,z] = truck.position, eye = camera.position;
      if (player!==local && (x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2>160**2) continue;
      const matrix = pose.update(truck.position, truck.rotation, truck.trailer);
      if (writeInstanceMatrix(bars,deck.count,pose.receiver)) barsChanged = true;
      if (writeInstanceMatrix(deck,deck.count++,matrix)) deckChanged = true;
      for (const axle of trailerAxles) for (const side of sides) {
        if (writeInstanceMatrix(tires,tires.count++,pose.wheel(side,axle))) wheelsChanged = true;
      }
    }
    bars.count = deck.count;
    bars.visible = deck.visible = tires.visible = deck.count > 0;
    if (barsChanged) bars.instanceMatrix.needsUpdate = true;
    if (deckChanged) deck.instanceMatrix.needsUpdate = true;
    if (wheelsChanged) tires.instanceMatrix.needsUpdate = true;
  });
  return <>
    <instancedMesh name="Recovery flatbeds" ref={body} args={[model.body,undefined,players.length]} count={0} frustumCulled={false}>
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
