import {OrbitControls} from '@react-three/drei';
import {useFrame,useThree} from '@react-three/fiber';
import {useRef} from 'react';
import {Vector3} from 'three';
import type {OrbitControls as Orbit} from 'three-stdlib';
import {useVehiclePhysicsInterpolator} from '../hooks/usePhysicsInterpolator';
import {recordAppliedPlayerCamera} from '../game/modes/tools/worldEntryReadiness';
export function InspectionCameraControls({playerId,enabled}:{playerId:string;enabled:boolean}){
 const {camera}=useThree(),controls=useRef<Orbit|null>(null),last=useRef(new Vector3()),offset=useRef(new Vector3()),delta=useRef(new Vector3()),initialized=useRef(false),{getInterpolated}=useVehiclePhysicsInterpolator(playerId);
 const applied=useRef({frame:-1,vehicle:undefined as string|null|undefined});
 useFrame(({clock})=>{const pose=getInterpolated(playerId),orbit=controls.current;if(!pose||!orbit)return;offset.current.fromArray(pose.position);if(!initialized.current){camera.position.copy(offset.current).add(new Vector3(6,3,-7));initialized.current=true;}else camera.position.add(delta.current.copy(offset.current).sub(last.current));last.current.copy(offset.current);orbit.target.copy(offset.current);orbit.target.y+=.4;applied.current.frame=clock.elapsedTime;applied.current.vehicle=pose.vehicle_id;},-2);
 // OrbitControls applies its target at -1; publish after that camera update.
 useFrame(({clock})=>{if(applied.current.frame!==clock.elapsedTime)return;camera.updateMatrixWorld(true);recordAppliedPlayerCamera(camera,clock.elapsedTime,playerId,applied.current.vehicle,'inspection');},-.005);
 return <OrbitControls ref={controls} makeDefault enabled={enabled} minDistance={1} maxDistance={35} enablePan enableZoom/>;
}
