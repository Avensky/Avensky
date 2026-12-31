import {
  BoxGeometry, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3,
  type BufferGeometry, type Object3D,
} from "three";
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { downtownSigns, downtownSource } from "../worldBuilder/props/downtownSignKit.ts";
import { loadPalmSignModels } from "./palmSignModels.ts";
import { roadSigns, type RoadSign } from "./roadSigns.ts";
import { plateDepth, signLettering } from "./signLettering.ts";

const streetKit=async()=>stagingAssetsEnabled && assetAvailable(downtownSource) ? downtownSigns() : undefined;
const kind=(s:RoadSign)=>s.kind==="street" ? "blade" : s.kind==="post" || s.kind==="stop" ? s.kind : "board";
type Kind=ReturnType<typeof kind>;

// A missing catalog entry or delayed decode never leaves a blank approach.
// Each sector owns its text. All sectors share the same four hardware meshes.
export function createPalmSigns(root:Object3D,signal:AbortSignal,invalidate=()=>{},
    loadStreet=streetKit, loadExterior=loadPalmSignModels, lettering=signLettering) {
  const unit=new BoxGeometry();
  const post=new CylinderGeometry(.5,.5,1,10).translate(0,.5,0);
  const stop=new CylinderGeometry(.5/Math.cos(Math.PI/8),.5/Math.cos(Math.PI/8),1,8,1,false,Math.PI/8).rotateX(Math.PI/2);
  const hardware:Record<Kind,BufferGeometry>={board:unit,blade:unit,stop,post};
  const metal=new MeshStandardMaterial({color:0xbac4ca,roughness:.5,metalness:.34,side:DoubleSide});
  const sectors=new Map<string,{batches:Map<Kind,InstancedMesh>;text:ReturnType<typeof lettering>}>();
  let exterior:Awaited<ReturnType<typeof loadExterior>>, started=false;
  function install(parts:Partial<typeof hardware>) {
    Object.assign(hardware,parts);
    for(const {batches} of sectors.values()) for(const [key,batch] of batches) {
      batch.geometry=hardware[key];
      batch.computeBoundingSphere();
    }
    invalidate();
  }
  function load() {
    started=true;
    void loadStreet().then(kit=>{
      // Downtown's decoder owns and shares these meshes with World Builder.
      if(kit && !signal.aborted) install(kit);
    }).catch(()=>{/* retain readable street blades */});
    void loadExterior(signal).then(kit=>{
      if(!kit) return;
      if(signal.aborted) {kit.board.dispose();kit.stop.dispose();return;}
      exterior=kit;
      install(kit);
    }).catch(()=>{/* retain readable guide panels and octagons */});
  }
  function evict(key:string) {
    const sector=sectors.get(key);
    if(!sector) return;
    sector.text?.dispose();
    for(const batch of sector.batches.values()) {batch.removeFromParent();batch.dispose();}
    sectors.delete(key);
  }
  signal.addEventListener("abort",()=>{
    for(const key of sectors.keys()) evict(key);
    metal.dispose(); unit.dispose(); post.dispose(); stop.dispose();
    exterior?.board.dispose(); exterior?.stop.dispose();
  },{once:true});

  return {
    replace(key:string,layers:readonly {geometry:BufferGeometry}[]) {
      if(signal.aborted || !key.startsWith("palm-")) return;
      evict(key);
      const sites=roadSigns(layers);
      if(!sites.length) return;
      if(!started) load();
      const batches=new Map<Kind,InstancedMesh>();
      for(const part of new Set(sites.map(kind))) {
        const group=sites.filter(site=>kind(site)===part);
        const batch=new InstancedMesh(hardware[part],metal,group.length);
        batch.name="Palm · "+part;
        const matrix=new Matrix4(),scale=new Vector3();
        group.forEach((site,i)=>{
          const depth=site.kind==="post"?site.width:plateDepth(site);
          matrix.makeRotationY(site.yaw).scale(scale.set(site.width,site.height,depth)).setPosition(...site.position);
          batch.setMatrixAt(i,matrix);
        });
        batches.set(part,batch);
        root.add(batch);
      }
      const text=lettering(sites);
      if(text) root.add(text.mesh);
      sectors.set(key,{batches,text});
    },
    summary() {
      const street=hardware.blade===unit?"fallback":"Downtown";
      return "street "+street+", guides "+(exterior?"Exterior":"fallback");
    },
  };
}
