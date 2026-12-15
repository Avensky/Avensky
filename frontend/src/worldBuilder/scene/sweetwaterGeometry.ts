import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Material
} from 'three';
import type { LayoutObject, V3 } from '../document/layoutDocument.ts';

type BasicPart = { group:string; detail:0|1|2; color:string };
type Solid = BasicPart & {shape:'box'|'cylinder';position:V3;size:V3;yaw:number};
type Face = BasicPart & {shape:'triangle';points:[V3,V3,V3]};
export type BayPart = Solid | Face;
type Tier = -1|0|1|2;
type Eye = {x:number;y:number;z:number};
const ignore=()=>{};

export function sweetwaterSites(items:readonly LayoutObject[]) {
  let yard=false,marina=false,tidal=false,liner=false,north=false,south=false,railNorth=false,railSouth=false;
  for(const o of items) {
    if(o.id==='marina-moored-b-street-celebrity')liner=true;
    if(!o.id.startsWith('south-bay-'))continue;
    const [x,,z]=o.position;
    if(o.id==='south-bay-coast-garden-north-0'&&Math.hypot(x-340,z-814)<10)north=true;
    if(o.id==='south-bay-coast-garden-south-0'&&Math.hypot(x-381,z-994)<10)south=true;
    if(o.id==='south-bay-river-trolley-22'&&Math.hypot(x-359,z-846)<10)railNorth=true;
    if(o.id==='south-bay-river-trolley-1'&&Math.hypot(x-417,z-1065)<10)railSouth=true;
    if(x<130 || x>370 || z<580 || z>1020)continue;
    if(o.id.startsWith('south-bay-coast-terminal-'))yard=true;
    if(o.id==='south-bay-club-marshlight-quay')marina=true;
    if(/^south-bay-coast-(slough|spit)-/.test(o.id))tidal=true;
  }
  return {yard,marina,tidal,liner,north,south,railNorth,railSouth};
}

export function harborDistance({x,y,z}:Eye) {
  return Math.hypot(x-215,y,z-810);
}

// Detail tiers share buffers. Raising the camera exposes the large forms
// first. The 150 m site radius covers the long quay and both breakwaters.
export function harborTier(distance:number,range:number,fast:boolean):Tier {
  if(distance>Math.min(range+150,1250))return -1;
  if(distance>(fast?305:490))return 0;
  return fast || distance>305 ? 1 : 2;
}

// A single draw per primitive type, even when all cars, masts, quayside
// lamps and reeds are present. A distance change updates only the count.
export function batches(group:Group, raw:BayPart[], unlit=false) {
  const ordered=raw.sort((a,b)=>a.detail-b.detail);
  const transform=new Matrix4(),color=new Color();
  const draws: {mesh:Mesh<BufferGeometry,Material>; counts:number[]}[]=[];
  for(const shape of ['box','cylinder','triangle'] as const){
    const parts=ordered.filter(p=>p.shape===shape);
    if(!parts.length)continue;
    const counts=[0,1,2].map(t=>parts.filter(p=>p.detail<=t).length);
    const material=unlit
      ? new MeshBasicMaterial({vertexColors:true,side:DoubleSide,toneMapped:false,fog:false,transparent:true,depthWrite:false})
      : new MeshStandardMaterial({side:DoubleSide,roughness:.84,vertexColors:shape==='triangle'});
    // The three distant ranges are authored back to front.
    if(unlit)material.forceSinglePass=true;
    let mesh:Mesh;
    if(shape==='triangle'){
      const geometry=new BufferGeometry(),xyz=new Float32Array(parts.length*9),rgb=new Float32Array(xyz.length);
      let i=0;
      for(const face of parts as Face[]){
        color.set(face.color);
        for(const p of face.points){xyz.set(p,i);color.toArray(rgb,i);i+=3}
      }
      geometry.setAttribute('position',new Float32BufferAttribute(xyz,3));
      geometry.setAttribute('color',new Float32BufferAttribute(rgb,3));
      if(!unlit)geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      mesh=new Mesh(geometry,material);
    }else{
      const geometry=shape==='box'?new BoxGeometry():new CylinderGeometry(.5,.5,1,10);
      const instances=new InstancedMesh(geometry,material,parts.length);
      (parts as Solid[]).forEach(({position,size,yaw,color:tint},i)=>{
        transform.makeRotationY(yaw);
        transform.elements[0]*=size[0];transform.elements[2]*=size[0];
        transform.elements[5]=size[1];transform.elements[8]*=size[2];transform.elements[10]*=size[2];
        transform.setPosition(...position);
        instances.setMatrixAt(i,transform);
        instances.setColorAt(i,color.set(tint));
      });
      instances.computeBoundingSphere();
      mesh=instances;
    }
    mesh.raycast=ignore;
    mesh.receiveShadow=!unlit;
    group.add(mesh);
    draws.push({mesh:mesh as Mesh<BufferGeometry,Material>,counts});
  }
  let shown:Tier=-1;
  group.visible=false;
  return {
    set(tier:Tier){
      if(shown===tier)return;
      shown=tier;
      group.visible=tier!==-1;
      if(tier===-1)return;
      for(const {mesh,counts} of draws){
        const count=counts[tier];
        mesh.visible=count>0;
        if(mesh instanceof InstancedMesh)mesh.count=count;
        else mesh.geometry.setDrawRange(0,count*3);
      }
    },
    fade(amount:number,brightness=1){
      for(const {mesh} of draws){
        const mat=mesh.material;
        mat.opacity=amount;
        if(mat instanceof MeshBasicMaterial)mat.color.setScalar(brightness);
      }
    },
    release(){
      for(const {mesh} of draws) {
        if(mesh instanceof InstancedMesh)mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
  };
}

export function harborScene(port:BayPart[],horizon:BayPart[],fast:boolean) {
  const root=new Group();
  const layer=(name:string,parts:BayPart[],unlit=false)=>{
    const group=new Group();
    group.name='sweetwater-'+name;root.add(group);
    const batch=batches(group,parts,unlit);
    return {group,...batch};
  };
  const coast=layer('waterfront',port.filter(p=>!fast||p.detail<2));
  // The 'installed' skyline is only for the standalone preview. Never
  // draw a second copy of assets already supplied by the world stream.
  const byGroup=(name:string)=>layer(name,horizon.filter(p=>p.group===name),name==='ridge');
  const ridge=byGroup('ridge'),downtown=byGroup('downtown'),village=byGroup('coronado'),liner=byGroup('fleet');
  const clamp=(v:number)=>Math.min(1,Math.max(0,v));
  return {
    root,
    update(eye:Eye,range:number,auto:boolean,linerResident:boolean,brightness:number,visibility:number){
      const d=harborDistance(eye);
      coast.set(harborTier(d,range,fast));
      const dt=Math.hypot(eye.x,eye.z+99);
      const cv=Math.hypot(eye.x+274,eye.z-394);
      const berth=Math.hypot(eye.x+148,eye.z+35);
      // Keep fixed ranges on explicit settings. Only distant, lightweight
      // silhouettes reach the auto skyline. Hide them on close inspection.
      downtown.set(dt>400 && dt<range && d<1200 ? 0 : -1);
      village.set(cv>230 && cv<range && d<1200 ? 0 : -1);
      liner.set(!linerResident && berth>240 && berth<range && d<1200 ? 0 : -1);
      const fromMouth=Math.hypot(eye.x-210,eye.z-947);
      const fade=clamp((950-fromMouth)/250)*clamp((420-eye.y)/160)*clamp((visibility-900)/1000);
      ridge.set(auto && fade>0 && eye.y>0 ? 0 : -1);
      if(ridge.group.visible) {
        // Bring the visual horizon inside the phone's shorter far plane.
        // Scaling about the eye keeps summit bearings and heights identical.
        const k=Math.min(1,range/(3420+fromMouth));
        ridge.group.scale.setScalar(k);
        ridge.group.position.set(eye.x*(1-k),eye.y*(1-k),eye.z*(1-k));
        ridge.fade(fade,brightness);
      }
    },
    dispose(){ for(const batch of [coast,ridge,downtown,village,liner])batch.release(); }
  };
}
