import {
  InstancedMesh, Matrix4, SpotLight, type BufferGeometry, type Object3D,
} from "three";
import crossing from "../../../avenlab-server/src/world/palmCrossing.json" with { type:"json" };
import north from "../../../avenlab-server/src/world/palmNorth.json" with { type:"json" };
import { palmLampSites, samplePalm, type LampSite } from "./palmAvenue.ts";
import { elevation } from "./palmNorthGarden.ts";
import { loadPalmLamp } from "./palmLampModel.ts";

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

export function createPalmStreetlights(root:Object3D,signal:AbortSignal,load=loadPalmLamp) {
  const sectors=new Map<string,LampSite[]>();
  const matrix=new Matrix4();
  const lights=Array.from({length:lightCount},()=>new SpotLight(0xffe3b1,0,24,1.16,.76,2));
  let model:Awaited<ReturnType<typeof load>>, batch:InstancedMesh|undefined;
  let dirty=true,loading=false,retryAt=0;
  let lastX=Infinity,lastZ=Infinity,lastNight=-1;

  async function start(now:number) {
    loading=true;
    try {
      const prop=await load(signal);
      if(!prop) { retryAt=Infinity; return; }
      if(signal.aborted) { prop.dispose(); return; }
      model=prop;
      batch=new InstancedMesh(prop.geometry,[prop.frame,prop.glass],capacity);
      batch.name="Palm Avenue · Street Lamp";
      batch.count=0;
      root.add(batch);
      dirty=true;
    } catch {
      // Don't leave a proxy or a floating light when a private asset fails.
      retryAt=now+30000;
    } finally { loading=false; }
  }
  signal.addEventListener("abort",()=>{
    sectors.clear();
    batch?.removeFromParent();
    batch?.dispose();
    model?.dispose();
    for(const light of lights) {
      light.removeFromParent();
      light.target.removeFromParent();
      light.dispose();
    }
  },{once:true});

  return {
    replace(key:string,layers:readonly {geometry:BufferGeometry}[]) {
      if(signal.aborted || !key.startsWith("palm-")) return;
      const sites=palmLampSites(layers);
      if(sites.length && key==="palm-crossing") rampSites(sites);
      if(sites.length) { sectors.set(key,sites); dirty=true; }
      else if(sectors.delete(key)) dirty=true;
    },
    summary() { return `lamps ${batch?.count ?? 0}, lit ${lights.filter(l=>l.intensity>0).length}`; },
    tick(x:number,z:number,now:number,night=0) {
      if(signal.aborted || !Number.isFinite(x+z+now+night)) return false;
      if(!model || !batch) {
        if(!loading && sectors.size && now>=retryAt) void start(now);
        return false;
      }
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
      batch.count=Math.min(capacity,nearby.length);
      for(let i=0;i<batch.count;i++) {
        const {x,y,z,dx,dz}=nearby[i].site;
        matrix.makeRotationY(Math.atan2(-dx,-dz)).setPosition(x,y,z);
        batch.setMatrixAt(i,matrix);
      }
      batch.instanceMatrix.needsUpdate=true;
      batch.computeBoundingSphere();
      model.glass.emissiveIntensity=darkness*3.8;

      // All visible lamps glow. Only nearby ones need real pools on cars,
      // pavement and foliage. Fade the outermost pool before reassigning it.
      const cutoff=Math.min(82,nearby[lightCount]?.distance ?? Infinity);
      for(let i=0;i<lights.length;i++) {
        const light=lights[i], candidate=nearby[i];
        if(!darkness || !nearby.length) {
          light.intensity=0;
          light.removeFromParent();
          light.target.removeFromParent();
          continue;
        }
        if(!light.parent) root.add(light,light.target);
        light.intensity=0;
        if(candidate) {
          const {x,y,z,dx,dz}=candidate.site;
          light.position.set(x+3.08*dx,y+8.19,z+3.08*dz);
          light.target.position.set(x+8*dx,y,z+8*dz);
          light.intensity=280*darkness*unit((cutoff-candidate.distance)/12);
        }
      }
      return true;
    },
  };
}
