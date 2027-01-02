import {
  DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Material, type Object3D, type WebGLRenderer,
} from "three";
import { hidePlantProxies, plantPlacements, type PlantPlacement, type VergeModel } from "./palmPlacements.ts";
import { approachWeight, coverageMaterial, detailWeight } from "./plantCoverage.ts";
import { plantAtlas } from "./palmPlantLod.ts";
import { applyTreeWind } from "../worldBuilder/scene/treeWind.ts";
import { weatherAt } from "./weather.ts";

export type GardenSpecies = "helios" | "datePalm" | "rose" | "oleander" | "laurel";
export type PlantModelId = GardenSpecies | "sycamore" | VergeModel;
export type PlantModel = {
  parts: {geometry: BufferGeometry; material: Material | Material[]}[];
  updateTime?: (seconds:number) => void;
};
type Install = (id: PlantModelId, model: PlantModel) => void;
type Layer = { geometry: BufferGeometry };
type WindAt = (x:number,z:number)=>ReturnType<typeof weatherAt>;
type Candidate = { plant: PlantPlacement; score: number; metres:number; key:string };
type Sector = { layers: Layer[]; plants: PlantPlacement[] };

// Species is a property of the root, independent of distance, instance
// budgets and which model loaded first.
export function gardenSpecies(p: PlantPlacement):PlantModelId | undefined {
  if(p.vergeModel)return p.vergeModel;
  switch(p.kind) {
    case "palm": return p.height>=9.4 ? "helios" : "datePalm";
    case "flower": return p.yaw<2.6 ? "rose" : "oleander";
    case "bush": return "laurel";
    case "tree": return "sycamore";
    // Older beds reserve these roots. Leave them empty until art is approved.
    case "agave": return undefined;
  }
}

// Near radius, full-mesh budget and last visible distance.
const detail = {
  helios: [81,18,650], datePalm: [81,18,650], sycamore: [65,9,650],
  GrassDetail04: [26,24,112], GrassBigDetail01: [30,16,125], ChamomileFlowersDetail02: [26,12,112],
  rose: [32,16,225], oleander: [32,18,225], laurel: [32,18,225],
} as const;

function batch(root: Object3D, id: PlantModelId, model: PlantModel) {
  let bottom = Infinity, top = -Infinity, radius = 0;
  for (const {geometry} of model.parts) {
    const position = geometry.getAttribute("position");
    for (let i=0; i<position.count; i++) {
      radius = Math.max(radius, Math.hypot(position.getX(i), position.getZ(i)));
      bottom = Math.min(bottom, position.getY(i));
      top = Math.max(top, position.getY(i));
    }
  }
  if (!(radius>0 && top>bottom && Number.isFinite(radius + top - bottom))) return;
  const [distance,limit,range]=detail[id];
  const palm=id==="helios" || id==="datePalm";
  const matrix = new Matrix4(), scale = new Vector3();
  // One shared arrival weight for both tiers. An atlas can become ready
  // several frames after the GLB when multiple species arrive together.
  const arrival={value:1};
  let readyAt:number|undefined;
  // The atlas reserves over 500 slots even on a sparse bank. Every write
  // covers the current packed prefix, including changes queued off camera.
  function uploadActive(attribute:InstancedBufferAttribute,count:number) {
    attribute.clearUpdateRanges();
    if(!count)return;
    attribute.addUpdateRange(0,count*attribute.itemSize);
    attribute.needsUpdate=true;
  }
  function tier(parts:PlantModel["parts"],capacity:number,name:string) {
    const coverage=new InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage);
    const wrap=(m:Material)=>coverageMaterial(m,name.endsWith("Far"),arrival);
    // Geometry and bounds vary by primitive. Root poses and wind do not.
    let poses:InstancedMesh["instanceMatrix"]|undefined;
    const meshes=parts.map(({geometry,material})=>{
      const mesh=new InstancedMesh(geometry,Array.isArray(material)?material.map(wrap):wrap(material),capacity);
      mesh.instanceColor=coverage;
      if(poses)mesh.instanceMatrix=poses;
      else poses=mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.name="palm-avenue-"+name;
      mesh.visible=false;
      mesh.count=0;
      mesh.receiveShadow=true;
      root.add(mesh);
      return mesh;
    });
    const plants:PlantPlacement[]=[];
    const heights:number[]=[];
    return {
      plants,coverage,
      put(p:PlantPlacement,weight:number,visible=1) {
        const i=plants.length;
        if(i>=capacity) return;
        const sink = Math.min(.25,p.height*.08);
        const width = .94*p.radius/radius, height = (p.height+sink)/(top-bottom);
        matrix.makeRotationY(p.yaw);
        matrix.scale(scale.set(width,height,width));
        matrix.setPosition(p.x,p.y-sink-bottom*height,p.z);
        meshes[0].setMatrixAt(i,matrix);
        coverage.setXYZ(i,weight,visible,1);
        heights[i]=height;
        plants.push(p);
      },
      commit() {
        uploadActive(coverage,plants.length);
        uploadActive(meshes[0].instanceMatrix,plants.length);
        for(const mesh of meshes) {
          mesh.visible=plants.length>0;
          mesh.count=plants.length;
          if(mesh.visible) {
            mesh.computeBoundingSphere();
            if(mesh.boundingSphere) mesh.boundingSphere.radius+=2;
          }
        }
      },
      animate(seconds:number,wind:WindAt) {
        if(!plants.length)return;
        const buffer=meshes[0].instanceMatrix;
        for(let i=0;i<plants.length;i++) {
          const p=plants[i];
          applyTreeWind(buffer.array,16*i,heights[i],wind(p.x,p.z),seconds,p.x,p.z,palm?1.32:.8);
        }
        uploadActive(buffer,plants.length);
      },
      dispose() { for(const mesh of meshes) {root.remove(mesh);mesh.dispose();
        for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material])mat.dispose();} },
    };
  }
  const near=tier(model.parts,limit,id);
  let far:ReturnType<typeof tier>|undefined, atlas:ReturnType<typeof plantAtlas>|undefined;
  let pending=true;
  const candidates:Candidate[]=[];
  let retained=new Map<string,number>();
  let ranked:Candidate[]=[];
  let lastStep=-Infinity;
  const fades:{key:string;nearIndex:number;farIndex:number;target:number}[]=[];
  const offered=new Set<string>();
  return {
    offer(plant:PlantPlacement,d2:number,waitForAtlas:boolean) {
      if(waitForAtlas && pending)return;
      if(d2>range*range) return;
      const key=plant.x+"/"+plant.y+"/"+plant.z;
      if(offered.has(key))return;
      offered.add(key);
      const metres=Math.sqrt(d2);
      const score=metres-(retained.has(key)?6:0);
      candidates.push({plant,score,metres,key});
    },
    bake(gl:WebGLRenderer,now:number) {
      if(!pending) return false;
      pending=false;
      try {
        atlas=plantAtlas(gl,model,{bottom,top,radius},range>300 ? 160 : 96);
        far=tier([atlas],512+limit,id+"Far");
        if(!near.plants.length)readyAt=now;
      } catch { /* Keep the source meshes available on limited GPUs. */ }
      return true;
    },
    arrive(now:number,still:boolean) {
      if(readyAt===undefined)return false;
      arrival.value=still ? 1 : Math.max(0,Math.min(1,(now-readyAt)/280));
      if(arrival.value===1)readyAt=undefined;
      return true;
    },
    summary() {
      return id+"="+near.plants.length+(far ? " "+id+"Far="+far.plants.length : "");
    },
    place(now:number,still:boolean,rebuild:boolean,waitForAtlas:boolean) {
      // Keep lastStep unset while queued. The first usable frame already
      // fades both passes in together and needs no second rank transition.
      if(waitForAtlas && pending)return false;
      if(!rebuild) {
        if(!far || !fades.length || now-lastStep<1000/30)return false;
        // During a blend only the coverage buffer changes. Repack matrices
        // once a slot becomes free or a layer is no longer needed.
        let repack=false;
        for(let i=fades.length-1;i>=0;i--) {
          const {key,nearIndex,farIndex,target}=fades[i];
          const w=approachWeight(retained.get(key)??0,target,now-lastStep);
          retained.set(key,w);
          near.coverage.setX(nearIndex,w);
          far.coverage.setX(farIndex,w);
          if(w===target) {
            fades.splice(i,1);
            if(w===0 || w===1)repack=true;
          }
        }
        uploadActive(near.coverage,near.plants.length);
        uploadActive(far.coverage,far.plants.length);
        if(!repack) {lastStep=now;return false;}
        for(const [key,w] of retained)if(!w)retained.delete(key);
      }
      if(rebuild) {
        candidates.sort((a,b)=>a.score-b.score);
        ranked=candidates.slice(0,far ? 512+limit : limit);
        candidates.length=0;
        offered.clear();
      }
      const elapsed=rebuild ? now-lastStep : 1;
      lastStep=now;
      fades.length=0;
      near.plants.length=0;
      if(far) far.plants.length=0;
      const next=new Map<string,number>();
      // Finish outgoing roots before giving their slots to incoming ones.
      // Never exceed the original full-detail budget, even at a cell seam.
      const selected=new Set<string>();
      for(const {key,metres} of ranked) {
        if(metres<distance && selected.size<limit)selected.add(key);
      }
      let reserved=0;
      if(!still && far)for(const {key} of ranked)
        if(retained.has(key))reserved++;
      for(const {plant,key,metres} of ranked) {
        if(!far) {near.put(plant,1);next.set(key,1);continue;}
        const active=selected.has(key);
        const previous=retained.get(key)??0;
        const target=active ? detailWeight(metres,distance) : 0;
        let weight=still || !Number.isFinite(elapsed) ? target : approachWeight(previous,target,elapsed);
        if(!still && previous>0)reserved--;
        if(!still && active && !previous && near.plants.length+reserved>=limit)weight=0;
        if(weight!==target && weight>0 && weight<1)
          fades.push({key,nearIndex:near.plants.length,farIndex:far.plants.length,target});
        if(weight>0) {near.put(plant,weight);next.set(key,weight);}
        if(weight<1) far.put(plant,weight,Math.min(1,(range-metres)/(.12*range)));
      }
      retained=next;
      near.commit();
      far?.commit();
      return true;
    },
    animate(seconds:number,wind:WindAt) {
      model.updateTime?.(seconds);
      near.animate(seconds,wind);
      far?.animate(seconds,wind);
    },
    dispose() {near.dispose();far?.dispose();atlas?.dispose();},
  };
}

function load(signal: AbortSignal, install: Install, meadowOnly=false) {
  void import("./palmPlantModels.ts").then(({loadPlantModels}) => {
    if (!signal.aborted) loadPlantModels(signal,install,meadowOnly);
  }).catch(() => { /* A missing detail chunk cannot block the road. */ });
}

export function createPalmVegetation(root: Object3D, signal: AbortSignal, start = load) {
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const sectors = new Map<string, Sector>();
  const batches = new Map<PlantModelId, NonNullable<ReturnType<typeof batch>>>();
  let x0 = Infinity, z0 = Infinity, last = -Infinity, dirty = false, still = false;
  let life: AbortController | undefined;
  let meadowRequested=false;
  function clear() {
    for (const b of batches.values()) b.dispose();
    batches.clear();
    for (const {layers} of sectors.values()) hidePlantProxies(layers,new Set());
    sectors.clear();
    life?.abort();
    life = undefined;
    meadowRequested=false;
  }
  signal.addEventListener("abort",clear,{once:true});

  // Anchor the storm to world space so camera motion and separate clients
  // cannot change wind direction. Reuse samples across both LODs and species.
  const windCells=new Map<number,ReturnType<typeof weatherAt>>();
  let windSeconds=0;
  const sampleWind:WindAt=(x,z)=>{
    const i=Math.floor(x/32),j=Math.floor(z/32),key=i*1048576+j;
    let w=windCells.get(key);
    if(!w){
      w=weatherAt(windSeconds,i*32+16,j*32+16);
      windCells.set(key,w);
    }
    return w;
  };
  function arrange(x: number, z: number, waitForAtlas:boolean) {
    for (const {plants} of sectors.values()) for (const p of plants) {
      const dx=p.x-x, dz=p.z-z;
      const id=gardenSpecies(p);
      if(id) batches.get(id)?.offer(p,dx*dx+dz*dz,waitForAtlas);
    }

    x0=x; z0=z; dirty=false;
  }
  return {
    summary() {
      return Array.from(batches.values(),b=>b.summary()).join(" ");
    },
    replace(key: string, layers: Layer[]) {
      if (signal.aborted || !(key==="coastal-relief" || key.startsWith("palm-"))) return;
      const old = sectors.get(key);
      if (old) hidePlantProxies(old.layers,new Set());
      const plants = plantPlacements(layers);
      // The brush provides placement data only. Hide its triangles once
      // per sector, including while models are loading or out of range.
      if (plants.length) {
        hidePlantProxies(layers,new Set(plants));
        sectors.set(key,{layers,plants});
      } else sectors.delete(key);
      dirty = true;
      if (!sectors.size) return clear();
      const first=!life;
      const active = life ??= new AbortController();
      const install:Install=(id,model) => {
        if (active.signal.aborted || batches.has(id)) return;
        const b = batch(root,id,model);
        if (b) { batches.set(id,b); dirty=true; }
      };
      if(first)start(active.signal,install);
      if(!meadowRequested && plants.some(p=>p.vergeModel)) {
        meadowRequested=true;
        start(active.signal,install,true);
      }
    },
    tick(x: number, z: number, now: number, gl?:WebGLRenderer, worldSeconds?:number) {
      if (!batches.size || !Number.isFinite(x+z+now)) return false;
      // At most one foliage atlas per frame across the whole corridor.
      if(gl) for(const b of batches.values()) if(b.bake(gl,now)) { dirty=true;break; }
      const rebuild = dirty || Math.hypot(x-x0,z-z0)>2 || still!==!!reduced?.matches;
      still = !!reduced?.matches;
      if (rebuild) arrange(x,z,!!gl);
      let changed=rebuild;
      for(const b of batches.values()) if(b.place(now,still,rebuild,!!gl))changed=true;
      if (!still && (changed || now-last>=1000/15)) {
        last=now;
        windSeconds=worldSeconds!==undefined && Number.isFinite(worldSeconds) ? worldSeconds : now/1000;
        windCells.clear();
        for (const b of batches.values()) b.animate(windSeconds,sampleWind);
      }
      for(const b of batches.values())if(b.arrive(now,still))changed=true;
      return changed;
    },
  };
}
