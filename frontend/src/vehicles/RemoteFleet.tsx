import { AssetBoundary } from "../components/debugger/AssetBoundary";
import { useAssetGLTF } from "../assets/useAssetGLTF";
import { a91Model, grSupraInstalled } from "./grSupraInstalled";
import { grSupraTraffic } from "./tools/grSupraTraffic";
import { sierraFleetCab, usesSierraCab } from "./tools/sierraFleetCab.ts";
import { useUIStore } from "../store/menus/uiStore";
import { useHeroLoadouts } from "./cosmetics/heroLoadouts";
import { passengerBus } from "../game/social/busSeat";
import {writeInstanceMatrix as writeMatrix} from './writeInstanceMatrix';
import {Suspense,useEffect,useMemo,useRef,useState,useSyncExternalStore,type ComponentType} from 'react';
import {useFrame} from '@react-three/fiber';
import {fleetArt,fleetArtVersion,retainFleetArt,subscribeFleetArt} from './fleetAssets';
import {Color,Group,InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,Object3D,Quaternion,Vector3} from 'three';
import {useFleetPoseReader} from '../hooks/usePhysicsInterpolator';
import {snapshotEntity,useNetworkStore} from '../store/session/networkStore';
import {useRenderSettingsStore} from '../store/presentation/renderSettingsStore';
import {useCombatStore} from '../combat/combatStore';
import {worldAim} from '../combat/turretPresentation';
import {vehicleAsset} from '../worldBuilder/vehicles/vehicleCatalog';
import {createFleetViewSelector,type FleetDetail} from './fleetDetail';
import {ae86Installed, ae86Donors} from './ae86Installed';
import {coastInstalled} from './coastInstalled';
import {remoteRoadDetail} from './damage/remoteRoadDetail';
import type {RosterEntity} from './rosterSelector';
import {normalizePaintFinish,type PaintFinish} from './cosmetics/paintFinishes';
import {applyPaintFinish,setVeyrite,shadeVeyrite,veyriteSkin,type VeyriteSkin} from '../game/preview/garageVehiclePaint';

const metallicOf=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?Math.max(0,Math.min(1,value)):.42;
const unit=new Vector3(1,1,1);
const hidden=new Matrix4().makeScale(0,0,0);
const up=new Vector3(0,1,0),axle=new Vector3(1,0,0);
type BatchProps={model:string;tier:FleetDetail|'seed';cars:RosterEntity[];scene:Group;finish?:PaintFinish;metallic?:number;skin?:VeyriteSkin;singleCab:boolean};
// Share the hero GLTF cache. Keep the lightweight fallback visible while
// the factory exterior is loading or if its private asset cannot be read.
function FactorySupraBatch(props: BatchProps) {
  const { scene } = useAssetGLTF(a91Model);
  return <InstancedBatch {...props} scene={grSupraTraffic(scene)} />;
}
function FleetBatch(props: BatchProps) {
  const fallback = <InstancedBatch {...props} />;
  if (!grSupraInstalled || props.model !== "supra") return fallback;
  return <AssetBoundary fallback={fallback}>
    <Suspense fallback={fallback}><FactorySupraBatch {...props} /></Suspense>
  </AssetBoundary>;
}
function InstancedBatch({model,tier,cars,scene:source,finish='gloss',metallic=.42,skin,singleCab}:BatchProps){
  const scene=singleCab ? sierraFleetCab(source) : source;
  const paintMaterials=useMemo(()=>scene.children.map(source=>{
    if(!(source instanceof Mesh)||source.name!=='paint')return null;
    const material=(source.material as MeshStandardMaterial).clone();
    material.color.set(0xffffff);
    applyPaintFinish(material, .45, finish, metallic);
    if(skin){
      setVeyrite(material,skin);
      material.onBeforeCompile = shader => shadeVeyrite(shader);
    }
    return material;
  }),[scene,finish,metallic,skin]);
  useEffect(()=>()=>paintMaterials.forEach(material=>material?.dispose()),[paintMaterials]);
  const parts=useMemo(()=>scene.children.filter((m):m is Mesh=>m instanceof Mesh),[scene]);
  const meshes=useRef<(InstancedMesh|null)[]>([]);
  const turret=useMemo(()=>parts.find(part=>part.name==='turret'),[parts]);
  const getInterpolated=useFleetPoseReader();
  const scratch=useRef(useMemo(()=>({vehicle:new Object3D(),part:new Object3D(),base:new Matrix4(),matrix:new Matrix4(),
    aim:new Vector3(),inverse:new Quaternion(),yaw:new Quaternion(),pivot:new Vector3(),color:new Color(),oldColor:new Color(),dirty:[] as boolean[],paintDirty:false}),[]));
  useFrame(()=>{
    const s=scratch.current,network=useNetworkStore.getState();
    s.dirty.fill(false);s.paintDirty=false;
    for(const [i,car] of cars.entries()){
      const pose=getInterpolated(car.id),c=pose?.combat;
      if(pose){
        s.vehicle.position.fromArray(pose.position);s.vehicle.quaternion.fromArray(pose.rotation);
        const shape=car.collider;
        s.pivot.set(0,(shape?.nominal_wheel_center_y??0)-(shape?.wheel_radius??.33),0).applyQuaternion(s.vehicle.quaternion);
        s.vehicle.position.add(s.pivot);s.vehicle.updateMatrix();
        s.aim.set(0,0,1);
        if(c?.role==='tank'){
          if(c.hull_locked && c.lock_yaw!==undefined){
            const pitch=c.lock_pitch??0;
            s.aim.set(Math.sin(c.lock_yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(c.lock_yaw)*Math.cos(pitch));
          } else {
            worldAim(s.aim,c.yaw,c.pitch).applyQuaternion(s.inverse.copy(s.vehicle.quaternion).invert());
          }
        }
      }
      const paint=snapshotEntity(network.snapshot,car.id)?.appearance?.body;
      for(const [j,source] of parts.entries()){
        const batch=meshes.current[j];if(!batch)continue;
        let transform=hidden;
        if(pose){
          transform=s.vehicle.matrix;
          if(turret && (source.name==='turret'||source.name==='cannon')){
            s.yaw.setFromAxisAngle(up,Math.atan2(s.aim.x,s.aim.z));
            s.base.compose(turret.position,s.yaw,unit);
            s.matrix.multiplyMatrices(transform,s.base);
            if(source.name==='cannon'){
              s.part.position.copy(source.position).sub(turret.position);
              s.part.quaternion.setFromAxisAngle(axle,-Math.atan2(s.aim.y,Math.hypot(s.aim.x,s.aim.z)));
              s.part.updateMatrix();s.matrix.multiply(s.part.matrix);
            }
            transform=s.matrix;
          }
        }
        if(writeMatrix(batch,i,transform))s.dirty[j]=true;
        if(source.name==='paint'){
          if(paint && /^#[0-9a-f]{6}$/i.test(paint))s.color.set(paint);else s.color.copy((source.material as MeshStandardMaterial).color);
          if(batch.instanceColor)batch.getColorAt(i,s.oldColor);
          if(!batch.instanceColor||s.oldColor.r!==Math.fround(s.color.r)||s.oldColor.g!==Math.fround(s.color.g)||s.oldColor.b!==Math.fround(s.color.b)){batch.setColorAt(i,s.color);s.paintDirty=true;}
        }
      }
    }
    meshes.current.forEach((batch,j)=>{if(!batch)return;batch.count=cars.length;if(s.dirty[j])batch.instanceMatrix.needsUpdate=true;
      if(parts[j].name==='paint'&&s.paintDirty&&batch.instanceColor)batch.instanceColor.needsUpdate=true;});
  });
  return <group name={`fleet-${model}-${tier}`}>{parts.map((p,j)=><instancedMesh key={p.uuid} ref={m=>{meshes.current[j]=m;}}
    name={`${model}-${tier}-${p.name}`} userData={{ cameraVehicleRoster: cars }}
    args={[p.geometry,paintMaterials[j]??p.material,cars.length]} count={0} frustumCulled={false}/>)}</group>;
}

// Vehicle selection substitutes the local model before the new driving rig
// loads. Match useLiveAppearance and keep UI subscriptions off remote cars.
function LocalSierraExterior(props: Omit<BatchProps, "singleCab">) {
  const selecting = useUIStore(s => s.overlay === "vehicle_select");
  const saved = useHeroLoadouts(s => selecting ? s.loadouts[props.model]?.roofStyle : undefined);
  const equipped = useNetworkStore(s => selecting ? undefined :
    snapshotEntity(s.snapshot, props.cars[0].id)?.appearance?.roofStyle);
  return <FleetBatch {...props} singleCab={usesSierraCab(props.model, selecting ? saved : equipped)} />;
}

/** Keep the current exterior on screen while its full rig loads or fails. */
export function VehicleExterior({entity,tier='medium'}:{entity:RosterEntity;tier?:FleetDetail}){
  const model=entity.vehicle_id??'';
  useSyncExternalStore(subscribeFleetArt,fleetArtVersion,fleetArtVersion);
  useEffect(()=>retainFleetArt(model,tier),[model,tier]);
  const finish=useNetworkStore(s=>normalizePaintFinish(snapshotEntity(s.snapshot,entity.id)?.appearance?.finish));
  const metallic=useNetworkStore(s=>metallicOf(snapshotEntity(s.snapshot,entity.id)?.appearance?.metallic));
  const skin=useNetworkStore(s=>veyriteSkin(snapshotEntity(s.snapshot,entity.id)?.appearance));
  const cab=useNetworkStore(s=>model==="sierra" && (s.playerId===entity.id ? "local" as const :
    usesSierraCab(model,snapshotEntity(s.snapshot,entity.id)?.appearance?.roofStyle)));
  const art=fleetArt(model,tier);
  if (!art) return null;
  const props={model,cars:[entity],finish,metallic,skin,...art};
  return cab==="local" ? <LocalSierraExterior {...props}/> : <FleetBatch {...props} singleCab={cab}/>;
}

// Pose packets usually leave every finish unchanged. Allocate one new
// snapshot only on a material edit, and keep prior React snapshots immutable.
function createFinishSelector(cars:RosterEntity[]){
  let last:{finish:PaintFinish;metallic:number;skin?:VeyriteSkin;singleCab:boolean}[]=[];
  return (s:ReturnType<typeof useNetworkStore.getState>)=>{
    let next=last;
    for(let i=0;i<cars.length;i++){
      const appearance=snapshotEntity(s.snapshot,cars[i].id)?.appearance;
      const finish=normalizePaintFinish(appearance?.finish),metallic=metallicOf(appearance?.metallic);
      const skin=veyriteSkin(appearance);
      const singleCab=usesSierraCab(cars[i].vehicle_id,appearance?.roofStyle);
      if(last[i]?.finish===finish && last[i].metallic===metallic && last[i].skin===skin && last[i].singleCab===singleCab)continue;
      if(next===last)next=last.slice();
      next[i]={finish,metallic,skin,singleCab};
    }
    last=next;
    return last;
  };
}

export function RemoteFleet({cars,DetailedVehicle}:{
  cars:RosterEntity[];
  DetailedVehicle?:ComponentType<{entity:RosterEntity;fallbackTier:FleetDetail}>;
}){
  const low=useRenderSettingsStore(s=>s.lowDetail),scoped=useCombatStore(s=>s.scope);
  const [levels,setLevels]=useState(()=>new Map<string,FleetDetail>());
  const [promoted,setPromoted]=useState<RosterEntity>();
  const detailed=!low && DetailedVehicle && promoted
    ? cars.find(car=>car.id===promoted.id && car.vehicle_id===promoted.vehicle_id) : undefined;
  const readPose=useFleetPoseReader();
  const previous=useRef(levels),next=useRef(-1);
  const scratch=useMemo(()=>({point:new Vector3(),local:new Vector3(),views:createFleetViewSelector()}),[]);
  const version=useSyncExternalStore(subscribeFleetArt,fleetArtVersion,fleetArtVersion);
  useFrame(({camera,clock,size})=>{
    if(clock.elapsedTime<next.current)return;
    next.current=clock.elapsedTime+.10;
    const network=useNetworkStore.getState(),chosen=new Map<string,FleetDetail>();
    const damage=remoteRoadDetail(low || !DetailedVehicle,detailed,readPose);
    const {point,views,local}=scratch;
    const me=passengerBus(network) ?? network.getMe();
    if(me)local.fromArray(me.position);
    views.update(camera,size.height);
    for(const car of cars){
      const pose=snapshotEntity(network.snapshot,car.id),asset=vehicleAsset(car.vehicle_id??'');
      if(!pose||!asset)continue;
      point.fromArray(pose.position);
      const distance=me?point.distanceTo(local):point.distanceTo(camera.position);
      const level=views.choose(point,asset.size,distance,previous.current.get(car.id),low,scoped);
      if(level)chosen.set(car.id,level);
      const look=pose.appearance;
      const upgraded=(ae86Installed && car.vehicle_id==="ae86" && !!ae86Donors(look?.ae86_parts)) ||
        coastInstalled && car.vehicle_id==="brz" &&
        (look?.coast_base==="gt86" || look?.coast_base==="frs" || look?.coast_kit==="v1" || look?.coast_kit==="v2");
      damage.consider(car,level,distance,pose.health?.road_parts,upgraded);
    }
    if(damage.selected!==promoted)setPromoted(damage.selected);
    if(chosen.size!==previous.current.size || [...chosen].some(([id,tier])=>previous.current.get(id)!==tier)){
      previous.current=chosen;setLevels(chosen);
    }
  });
  useEffect(()=>{
    const releases=cars.flatMap(car=>{
      const tier=levels.get(car.id);
      return tier?[retainFleetArt(car.vehicle_id??'',tier)]:[];
    });
    return ()=>releases.forEach(release=>release());
  },[cars,levels]);
  const selectFinishes=useMemo(()=>createFinishSelector(cars),[cars]);
  const finishes=useNetworkStore(selectFinishes);
  const batches=useMemo(()=>{
    const batches=new Map<string,BatchProps>();
    for(const [index,car] of cars.entries()){
      // The detailed rig owns its own Suspense/error exterior. Never draw
      // a second, intact instance underneath the missing panels.
      if(car===detailed)continue;
      const {finish,metallic,skin,singleCab}=finishes[index];
      const tier=levels.get(car.id),model=car.vehicle_id;
      if(!tier||!model)continue;
      const art=fleetArt(model,tier,version);
      if(!art)continue;
      const key=model+'-'+art.tier+'-'+finish+'-'+metallic+'-'+(skin??'')+(singleCab?'-single-cab':'');
      const group=batches.get(key)??{model,...art,finish,metallic,skin,singleCab,cars:[]};
      group.cars.push(car);batches.set(key,group);
    }
    return [...batches];
  },[cars,levels,version,finishes,detailed]);
  return <>{batches.map(([key,batch])=><FleetBatch key={key} {...batch}/>)}
    {detailed && DetailedVehicle && <DetailedVehicle key={detailed.id} entity={detailed} fallbackTier="near"/>}
  </>;
}
