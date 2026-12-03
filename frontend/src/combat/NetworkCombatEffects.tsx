import {useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import {Color,InstancedMesh,Object3D,Quaternion,Vector3} from 'three';
import {useNetworkStore,type PhysicsEntitySnapshot,type PhysicsSnapshot} from '../store/session/networkStore';
import {weaponVisuals} from './weaponVisuals';
import {worldAim} from './turretPresentation';
import {emitAbilitySparks} from './abilitySparks';

const weaponSpark=new Color('#ffbc55'),healingSpark=new Color('#76efb1');
type Burst={position:Vector3;color:Color;size:number;born:number;life:number};
type Beam={matrix:import('three').Matrix4;born:number};
type Mark={position:Vector3;rotation:Quaternion;size:number;born:number};
const forward=new Vector3(0,0,1);
const MARK_LIMIT=64,BURST_LIMIT=48,MARK_LIFE=12;
/** Confirmed snapshot counters drive local and remote effects. No input prediction,
 * initial-snapshot replay, permanent debris or unbounded per-bullet scene nodes. */
export function NetworkCombatEffects(){
 const flashes=useRef<InstancedMesh>(null),scorches=useRef<InstancedMesh>(null),beams=useRef<InstancedMesh>(null);
 const state=useRef(useMemo(()=>({snapshot:null as PhysicsSnapshot|null,observed:new Map<string,PhysicsEntitySnapshot>(),
  live:new Set<string>(),bursts:[] as Burst[],marks:[] as Mark[],beams:[] as Beam[],room:-1}),[]));
 const scratch=useRef(new Object3D());
 useFrame(({clock})=>{
  const network=useNetworkStore.getState(),snapshot=network.connected?network.snapshot:null,now=clock.elapsedTime,s=state.current;
  // Only receipt of a new snapshot can create shots. An idle render frame
  // need not walk every vehicle or upload empty instance matrices.
  if(snapshot!==s.snapshot){
   s.snapshot=snapshot;
   const room=network.getMe()?.room_id??network.room_id??-1;
   if(!snapshot||room!==s.room){s.room=room;s.observed.clear();s.bursts.length=0;s.marks.length=0;s.beams.length=0;}
   const live=s.live;live.clear();
   for(const entity of snapshot?.entities??[]){
    if(room!==-1&&entity.room_id!==room)continue;
    if(!entity.combat&&!entity.support&&!entity.guard&&!entity.barrage)continue;
    live.add(entity.id);
    const previous=s.observed.get(entity.id);
    s.observed.set(entity.id,entity);
    if(!previous||previous.vehicle_id!==entity.vehicle_id)continue;
    const volley=entity.barrage;
    if(volley && volley.pulse!==previous.barrage?.pulse){
      for(const trace of volley.traces){
        const from=new Vector3(...trace.from),to=new Vector3(...trace.to),dir=to.clone().sub(from),length=dir.length();
        if(!Number.isFinite(length)||length<.01)continue;
        const beam=scratch.current;beam.position.copy(from).lerp(to,.5);beam.quaternion.setFromUnitVectors(forward,dir.divideScalar(length));
        const width=trace.cannon?.095:.032;beam.scale.set(width,width,length);beam.updateMatrix();
        s.beams.push({matrix:beam.matrix.clone(),born:now});
        s.bursts.push({position:from,color:weaponSpark,size:trace.cannon?.45:.12,born:now,life:.12},
          {position:to,color:weaponSpark,size:trace.cannon?.8:.18,born:now,life:.18});
      }
    }
    emitAbilitySparks(previous,entity,(point,healing)=>{
      s.bursts.push({position:new Vector3(...point),color:healing?healingSpark:weaponSpark,size:.32,born:now,life:.22});
    });
    const c=entity.combat,lastShot=previous.combat?.shot;
    if(!c||lastShot===undefined||!c.shot||c.shot<=lastShot)continue;
    const weapon=c.shot_weapon||c.weapon,cannon=entity.vehicle_id==='tank' && (weapon==='cannon'||!weapon);
    const anchor=weaponVisuals.get(entity.id)?.[weapon==='basket'?'basket':cannon?'cannon':'coax'];
    const direction=worldAim(new Vector3(),c.yaw,c.pitch);
    const muzzle=anchor?anchor.getWorldPosition(new Vector3()):c.shot_origin?new Vector3(...c.shot_origin):new Vector3(c.x,c.y,c.z).applyQuaternion(new Quaternion(...entity.rotation)).add(new Vector3(...entity.position)).addScaledVector(direction,cannon?4.1:1.05);
    s.bursts.push({position:muzzle,color:weaponSpark,size:cannon?.45:.12,born:now,life:cannon?.12:.065});
    if(c.impact&&c.impact.every(Number.isFinite)){
     const normal=c.impact_normal?new Vector3(...c.impact_normal).normalize():direction.clone().negate();
     const position=new Vector3(...c.impact).addScaledVector(normal,.025);
     s.bursts.push({position,color:weaponSpark,size:cannon?1.15:.20,born:now,life:cannon?.28:.12});
     if(weapon!=='spray'&&c.impact_static&&c.impact_normal)s.marks.push({position,rotation:new Quaternion().setFromUnitVectors(new Vector3(0,0,1),normal),size:cannon?.65:.12,born:now});
    }
   }
   for(const id of s.observed.keys())if(!live.has(id))s.observed.delete(id);
   if(s.bursts.length>BURST_LIMIT)s.bursts.splice(0,s.bursts.length-BURST_LIMIT);
   if(s.marks.length>MARK_LIMIT)s.marks.splice(0,s.marks.length-MARK_LIMIT);
  }
  for(let i=s.bursts.length-1;i>=0;i--)if(now-s.bursts[i].born>=s.bursts[i].life)s.bursts.splice(i,1);
  while(s.marks.length && now-s.marks[0].born>=MARK_LIFE)s.marks.shift();
  while(s.beams.length && (s.beams.length>BURST_LIMIT || now-s.beams[0].born>.10))s.beams.shift();
  if(beams.current){
    const batch=beams.current;
    if(batch.count!==s.beams.length || s.beams.at(-1)?.born===now){
      batch.count=s.beams.length;
      if(batch.count){s.beams.forEach((beam,i)=>batch.setMatrixAt(i,beam.matrix));batch.instanceMatrix.needsUpdate=true;}
    }
  }
  const object=scratch.current;
  const flashMesh=flashes.current;
  if(flashMesh){
   flashMesh.count=s.bursts.length;
   s.bursts.forEach((burst,i)=>{
    const age=(now-burst.born)/burst.life;
    object.position.copy(burst.position);
    object.quaternion.identity();
    object.scale.setScalar(burst.size*(1+age*2)*(1-age));
    object.updateMatrix();
    flashMesh.setMatrixAt(i,object.matrix);
    flashMesh.setColorAt(i,burst.color);
   });
   if(flashMesh.count){
    flashMesh.instanceMatrix.needsUpdate=true;
    if(flashMesh.instanceColor)flashMesh.instanceColor.needsUpdate=true;
   }
  }
  if(scorches.current && (scorches.current.count!==s.marks.length || (s.marks.length>0 && (s.marks.at(-1)!.born===now || now-s.marks[0].born>MARK_LIFE-2)))){s.marks.forEach((m,i)=>{object.position.copy(m.position);object.quaternion.copy(m.rotation);object.scale.setScalar(m.size*Math.min(1,(MARK_LIFE-now+m.born)/2));object.updateMatrix();scorches.current!.setMatrixAt(i,object.matrix);});scorches.current.count=s.marks.length;if(s.marks.length)scorches.current.instanceMatrix.needsUpdate=true;}
 });
 return <group name="Confirmed weapon effects" userData={{hudSightTransparent:true}}>
  <instancedMesh ref={flashes} args={[undefined,undefined,BURST_LIMIT]} count={0} frustumCulled={false}><sphereGeometry args={[1,8,6]}/><meshBasicMaterial color="white" toneMapped={false} transparent opacity={.8} depthWrite={false}/></instancedMesh>
  <instancedMesh ref={scorches} args={[undefined,undefined,MARK_LIMIT]} count={0} frustumCulled={false}><circleGeometry args={[1,12]}/><meshBasicMaterial color="#201b17" transparent opacity={.7} depthWrite={false} polygonOffset polygonOffsetFactor={-2}/></instancedMesh>
  <instancedMesh name="Barrage tracers" ref={beams} args={[undefined,undefined,BURST_LIMIT]} count={0} frustumCulled={false}><boxGeometry args={[1,1,1]}/><meshBasicMaterial color="#ffd291" toneMapped={false} depthWrite={false}/></instancedMesh>
 </group>;
}
