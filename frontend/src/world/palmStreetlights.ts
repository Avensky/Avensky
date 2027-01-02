import {
  InstancedMesh, Matrix4, SpotLight, type BufferGeometry, type Object3D,
} from "three";
import crossing from "../../../avenlab-server/src/world/palmCrossing.json" with { type:"json" };
import north from "../../../avenlab-server/src/world/palmNorth.json" with { type:"json" };
import { palmLampSites, samplePalm, type LampSite } from "./palmAvenue.ts";
import { elevation } from "./palmNorthGarden.ts";
import { palmLampModel, roadway, intersection } from "./palmLampModel.ts";

const capacity=96, reach=440, lightCount=4;
const unit=(n:number)=>Math.max(0,Math.min(1,n));

// On Exit 5A and the return to I-5 the verge can be nearly a metre below
// the deck. Seat each foundation in the actual outside bank triangles.
function rampSites(sites:LampSite[]) {
  for(const rows of [north.exit,north.entry]) {
    const start=rows===north.exit ? 14693 : 14148;
    for(let z=start;z<rows[rows.length-1][0]-18;z+=40) {
      const x=samplePalm(rows,z)[2]+.8;
      const y=Math.max(elevation(north.banks,x,z),elevation(crossing.banks,x,z));
      if(Number.isFinite(y)) sites.push({x,y:y-.16,z,dx:-1,dz:0});
    }
  }
}

// Both batches share one visibility budget and one set of real lights.
// Only the upper extension is instanced on signals. The street owns the mast.
function fixtureBatch(root:Object3D,mast:boolean) {
  const model=palmLampModel(mast);
  const batch=new InstancedMesh(model.geometry,[model.frame,model.glass],capacity);
  batch.name=mast ? "Palm · Signal lighting" : "Palm · Highway lighting";
  batch.count=0;
  root.add(batch);
  return {batch,model};
}

export function createPalmStreetlights(root:Object3D,signal:AbortSignal) {
  const sectors=new Map<string,LampSite[]>();
  const matrix=new Matrix4();
  const lights=Array.from({length:lightCount},()=>new SpotLight(0xffebcf,0,28,1.10,.78,2));
  const batches=new Map<boolean,ReturnType<typeof fixtureBatch>>();
  let dirty=true,lastX=Infinity,lastZ=Infinity,lastNight=-1;

  signal.addEventListener("abort",()=>{
    sectors.clear();
    for(const {batch,model} of batches.values()) {
      batch.removeFromParent();
      batch.dispose();
      model.dispose();
    }
    batches.clear();
    for(const light of lights) {
      light.removeFromParent();
      light.target.removeFromParent();
      light.dispose();
    }
  },{once:true});

  return {
    replace(key:string,layers:readonly {geometry:BufferGeometry}[]) {
      if(signal.aborted || (!key.startsWith("palm-") && !key.startsWith("ib-eighth:"))) return;
      const sites=palmLampSites(layers);
      if(sites.length && key==="palm-crossing") rampSites(sites);
      if(sites.length) { sectors.set(key,sites); dirty=true; }
      else if(sectors.delete(key)) dirty=true;
    },
    summary() {
      const road=batches.get(false)?.batch.count ?? 0, mast=batches.get(true)?.batch.count ?? 0;
      return `lamps ${road+mast}, lit ${lights.filter(l=>l.intensity>0).length}, highway ${road}, signal ${mast}`;
    },
    tick(x:number,z:number,now:number,night=0) {
      if(signal.aborted || !Number.isFinite(x+z+now+night)) return false;
      const darkness=Math.round(unit(night)*255)/255;
      if(!dirty && lastNight===darkness && Math.hypot(x-lastX,z-lastZ)<(darkness ? 2 : 12)) return false;
      dirty=false;
      lastX=x; lastZ=z; lastNight=darkness;
      const nearby:{site:LampSite; distance:number}[]=[];
      for(const sites of sectors.values()) for(const site of sites) {
        const distance=Math.hypot(site.x-x,site.z-z);
        if(distance<reach) nearby.push({site,distance});
      }
      nearby.sort((a,b)=>a.distance-b.distance);
      for(const {batch} of batches.values()) batch.count=0;
      for(let i=0;i<Math.min(capacity,nearby.length);i++) {
        const {x,y,z,dx,dz,mastGround}=nearby[i].site;
        const mast=mastGround!==undefined;
        let group=batches.get(mast);
        if(!group) {
          group=fixtureBatch(root,mast);
          batches.set(mast,group);
        }
        matrix.makeRotationY(Math.atan2(-dx,-dz)).setPosition(x,y,z);
        group.batch.setMatrixAt(group.batch.count++,matrix);
      }
      for(const {batch,model} of batches.values()) {
        batch.visible=batch.count>0;
        batch.instanceMatrix.needsUpdate=true;
        if(batch.visible) batch.computeBoundingSphere();
        model.glass.emissiveIntensity=darkness*3.8;
      }

      // Fade the outermost pool before reassigning it. The housing and
      // light origin use the same dimension pair even on sloping ramps.
      const cutoff=Math.min(82,nearby[lightCount]?.distance ?? Infinity);
      for(let i=0;i<lights.length;i++) {
        const light=lights[i], candidate=nearby[i];
        if(!darkness || !candidate || candidate.distance>=82) {
          light.intensity=0;
          light.removeFromParent();
          light.target.removeFromParent();
          continue;
        }
        if(!light.parent) root.add(light,light.target);
        const {x,y,z,dx,dz,mastGround}=candidate.site;
        const mast=mastGround!==undefined;
        const {reach,height}=mast ? intersection : roadway;
        const ground=mastGround ?? y;
        light.position.set(x+reach*dx,y+height,z+reach*dz);
        light.target.position.set(x+(reach+4.8)*dx,ground,z+(reach+4.8)*dz);
        light.intensity=(mast ? 510 : 385)*darkness*unit((cutoff-candidate.distance)/12);
      }
      return true;
    },
  };
}
