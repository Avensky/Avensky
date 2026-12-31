import {
  Box3, Color, DataTexture, FrontSide, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, Vector3, type Group, type Object3D,
} from "three";

type Fleet = Pick<typeof import("../vehicles/fleetAssets.ts"), "fleetArt"|"retainFleetArt"|"subscribeFleetArt">;
type Slot = { x:number; y:number; z:number; yaw:number };
type Car = Slot & { model:string; color:Color };
type Tier = "medium" | "far";
const bodies = ["cx30","cx30","fortuner","cx30","brz","fortuner","camaro","brz","cx30"];
const finishes = [
  0xe7e8e5,0x9da9b1,0x253342,0xe1e3df,0x334c69,0x4e5459,0xbbc2c7,0x852d36,
  0xe9eae9,0x1c2229,0x81919b,0x2a696c,0xdedbce,0xb0b8ba,0x252832,0x9b745d,
];

// Stable across sector loads, camera tiers and the order of occupied bays.
function parked(slot:Slot):Car {
  let h=Math.imul(Math.round(slot.x*100),73856093)^Math.imul(Math.round(slot.z*100),19349663);
  h=Math.imul(h^(h>>>16),0x45d9f3b);
  h=(h^(h>>>16))>>>0;
  return {...slot,model:bodies[h%bodies.length],color:new Color(finishes[(h>>>12)%finishes.length])};
}

async function loadFleet():Promise<Fleet> {
  const [fleet,{assetAvailable},{vehicleLodUrl}]=await Promise.all([
    import("../vehicles/fleetAssets.ts"),import("../assets/runtimeAssets.ts"),import("../vehicles/assetCatalog.ts"),
  ]);
  return {...fleet,retainFleetArt(model,tier) {
    return assetAvailable(vehicleLodUrl(model,tier)) ? fleet.retainFleetArt(model,tier) : ()=>{};
  }};
}

// Road exteriors have separate paint, trim and glass draws. Leave the
// traffic cache's geometry, factory finish and glass untouched.
function batch(root:Object3D, scene:Group, capacity:number) {
  const bounds=new Box3().setFromObject(scene), center=bounds.getCenter(new Vector3());
  const origin=new Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z);
  const parts=scene.children.flatMap(source=>{
    if(!(source instanceof Mesh) || !(source.material instanceof MeshStandardMaterial)) return [];
    const material=source.material.clone();
    const paint=source.name==="paint";
    if(paint) material.color.set(0xffffff);
    if(source.name==="glass") {
      // The baked cabin is empty. Keep its tinted vertex colors opaque so
      // unsorted glass on successive rows cannot show through the roofs.
      material.transparent=false;
      material.depthWrite=true;
      material.opacity=1;
      material.side=FrontSide;
    }
    const mesh=new InstancedMesh(source.geometry,material,capacity);
    mesh.name="park-ride-"+source.name;
    mesh.receiveShadow=true;
    root.add(mesh);
    return [{mesh,paint,local:new Matrix4().multiplyMatrices(origin,source.matrixWorld)}];
  });
  const pose=new Matrix4(), matrix=new Matrix4();
  return {
    capacity,
    update(cars:Car[]) {
      for(const [i,car] of cars.entries()) {
        pose.makeRotationY(car.yaw).setPosition(car.x,car.y,car.z);
        for(const {mesh,paint,local} of parts) {
          mesh.setMatrixAt(i,matrix.multiplyMatrices(pose,local));
          if(paint) mesh.setColorAt(i,car.color);
        }
      }
      for(const {mesh} of parts) {
        mesh.count=cars.length;
        mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
        mesh.computeBoundingSphere();
      }
    },
    dispose() {
      for(const {mesh} of parts) {
        root.remove(mesh);
        mesh.dispose();
        mesh.material.dispose();
      }
    },
  };
}

// A single soft contact pass under the whole lot. No per-car shadow cameras.
function contacts(root:Object3D,capacity:number) {
  const size=32, rgba=new Uint8Array(size*size*4);
  for(let i=0;i<size*size;i++) {
    const u=2*((i%size+.5)/size)-1, v=2*((Math.floor(i/size)+.5)/size)-1;
    rgba[4*i+3]=190*Math.max(0,1-u**4-v**6);
  }
  const map=new DataTexture(rgba,size,size);
  map.magFilter=map.minFilter=LinearFilter;
  map.needsUpdate=true;
  const geo=new PlaneGeometry(2.5,5.05).rotateX(-Math.PI/2);
  const mat=new MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  const mesh=new InstancedMesh(geo,mat,capacity);
  mesh.name="park-ride-contact";
  root.add(mesh);
  const matrix=new Matrix4();
  return {
    capacity,
    update(cars:Car[]) {
      for(const [i,p] of cars.entries()) mesh.setMatrixAt(i,matrix.makeRotationY(p.yaw).setPosition(p.x,p.y+.012,p.z));
      mesh.count=cars.length;
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
    },
    dispose() {root.remove(mesh);mesh.dispose();geo.dispose();mat.dispose();map.dispose();},
  };
}

export function createStationFleet(root:Object3D,signal:AbortSignal,load=loadFleet) {
  const sectors=new Map<string,Car[]>(), requests=new Map<string,()=>void>();
  const batches=new Map<Group,ReturnType<typeof batch>>();
  let shadows:ReturnType<typeof contacts>|undefined;
  let fleet:Fleet|undefined, unsubscribe:(()=>void)|undefined, loading=false;
  let x0=Infinity,z0=Infinity,dirty=false;
  let summary="";
  function clear() {
    for(const release of requests.values()) release();
    requests.clear();
    for(const b of batches.values()) b.dispose();
    batches.clear();
    shadows?.dispose();
    shadows=undefined;
    unsubscribe?.();
    unsubscribe=undefined;
    summary="";
  }
  signal.addEventListener("abort",()=>{sectors.clear();clear();},{once:true});
  return {
    summary:()=>summary,
    replace(key:string,slots:readonly Slot[]) {
      if(signal.aborted) return;
      if(slots.length) sectors.set(key,slots.map(parked));
      else if(!sectors.delete(key)) return;
      if(!sectors.size) clear();
      dirty=true;
    },
    tick(x:number,z:number) {
      if(signal.aborted || !Number.isFinite(x+z)) return false;
      if(!dirty && (!sectors.size || Math.hypot(x-x0,z-z0)<4)) return false;
      dirty=false; x0=x; z0=z;
      const cars:Car[]=[];
      const d2=(p:Car)=>(p.x-x)**2+(p.z-z)**2;
      let capacity=0;
      for(const residents of sectors.values()) {
        capacity+=residents.length;
        for(const p of residents) if(d2(p)<480**2) cars.push(p);
      }
      if(!cars.length) {clear();return true;}
      if(!fleet) {
        if(!loading) {
          loading=true;
          void load().then(api=>{if(!signal.aborted) {fleet=api;dirty=true;}})
            .catch(()=>{ /* Optional scenery must not fail the road view. */ })
            .finally(()=>{loading=false;});
        }
        return false;
      }
      unsubscribe??=fleet.subscribeFleetArt(()=>{dirty=true;});
      const api=fleet, wanted=new Map<string,Group|undefined>();
      function request(model:string,tier:Tier) {
        const key=model+"-"+tier;
        if(wanted.has(key)) return wanted.get(key);
        if(!requests.has(key)) requests.set(key,api.retainFleetArt(model,tier));
        const art=api.fleetArt(model,tier);
        // Never expand a single player's close-up tier over a hundred bays.
        const scene=art?.tier===tier ? art.scene : undefined;
        wanted.set(key,scene);
        return scene;
      }
      const groups=new Map<Group,Car[]>(), placed:Car[]=[];
      let medium=0,far=0,seed=0;
      let fallback:Group|undefined;
      cars.sort((a,b)=>d2(a)-d2(b));
      for(const [i,p] of cars.entries()) {
        // Beyond the station block, keep each car's own bundled silhouette.
        // A drive past Hollister should not stream the entire car park.
        const remote=d2(p)>120**2;
        const distant=remote?undefined:request(p.model,"far");
        const silhouette=remote?api.fleetArt(p.model,"far",0)?.scene:undefined;
        const detail=i<12 && d2(p)<38**2 ? request(p.model,"medium") : undefined;
        // Some cold-join silhouettes omit large panels. The compact crossover
        // has a continuous roof and flanks even in its bundled seed.
        const scene=detail??distant??silhouette??(fallback??=api.fleetArt("cx30","far",0)?.scene);
        if(!scene) continue;
        if(detail) medium++; else if(distant) far++; else seed++;
        let group=groups.get(scene);
        if(!group) {group=[];groups.set(scene,group);}
        group.push(p);
        placed.push(p);
      }
      for(const [key,release] of requests) if(!wanted.has(key)) {release();requests.delete(key);}
      for(const [scene,b] of batches) if(!groups.has(scene) || b.capacity<capacity) {
        b.dispose();batches.delete(scene);
      }
      for(const [scene,group] of groups) {
        let b=batches.get(scene);
        if(!b) {b=batch(root,scene,capacity);batches.set(scene,b);}
        b.update(group);
      }
      if(!shadows || shadows.capacity<capacity) {
        shadows?.dispose();shadows=contacts(root,capacity);
      }
      shadows.update(placed);
      summary="parked="+placed.length+" medium="+medium+" far="+far+" seed="+seed;
      return true;
    },
  };
}
