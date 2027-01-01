import { Box3, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";
import { machineAlloy } from "./fleetFinish.ts";

// Exact six fitted Tatra wheel assemblies. Each is partitioned into three
// atlas primitives; the shells, dump body and articulated tailgate are not.
const tatra = [
  ["FrontLeft", [[3513,6402],[3028,3300],[81,81]]],
  ["FrontRight", [[3417,6300],[3155,3411],[69,69]]],
  ["MiddleLeft", [[6732,11166],[4762,5718],[532,540]]],
  ["MiddleRight", [[6473,9699],[4782,6174],[1210,1554]]],
  ["RearLeft", [[5049,8184],[6308,8604],[611,633]]],
  ["RearRight", [[5487,8814],[6082,7998],[615,615]]],
] as const;
const forkliftRims = [
  [2971,-4052,1365,136,1318,1318], [-2822,-4052,1356,136,1318,1318],
  [2796,-4305,-5923,110,1071,1071], [-2625,-4305,-5932,110,1071,1071],
];
const forkliftTires = [
  [2616,-4052,1365,838,2531,2532], [-2467,-4052,1357,838,2531,2532],
  [2508,-4305,-5924,682,2060,2061], [-2336,-4305,-5931,682,2060,2061],
];

function opaque(mesh: Mesh, slot: string) {
  const m=mesh.material;
  return m instanceof MeshStandardMaterial && m.name===slot && !!m.map &&
    !m.transparent && !m.alphaMap && !m.alphaTest && !m.emissiveMap && !!mesh.geometry.attributes.uv;
}

function owned(source: MeshStandardMaterial) {
  const m=source.clone();
  m.onBeforeCompile=source.onBeforeCompile;
  const key=source.customProgramCacheKey();
  m.customProgramCacheKey=()=>key;
  return m;
}

function tatraFinish(meshes: Mesh[]) {
  const chosen: Mesh[]=[];
  for (const [part, shapes] of tatra) for (let i=0;i<shapes.length;i++) {
    const [v,k]=shapes[i];
    const match=meshes.filter(m=>m.name===part+"_Object_"+(19+i) &&
      m.parent?.name==="Tatra"+part && opaque(m,"Material.001") &&
      m.geometry.attributes.position?.count===v && m.geometry.index?.count===k);
    if (match.length!==1) return;
    chosen.push(match[0]);
  }
  // Sampled donor colors: the painted steel face lies within 0.22 m of
  // the axis, around sRGB 80–100; the sidewall/tread is ~50. Keep the
  // middle band and dark hardware authored, and normalize only the outer tire.
  const r="length(alloyPosition.yz)";
  const expression="(1.-smoothstep(.20,.23,"+r+"))*smoothstep(.045,.085,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)))";
  const rubber="smoothstep(.36,.40,"+r+")";
  const originals=new Map<Mesh,MeshStandardMaterial>(), copies=new Map<MeshStandardMaterial,MeshStandardMaterial>();
  for (const mesh of chosen) {
    const source=mesh.material as MeshStandardMaterial;
    let m=copies.get(source);
    if (!m) {
      m=owned(source);
      machineAlloy(m,{expression,scale:1,rubber});
      m.needsUpdate=true; copies.set(source,m);
    }
    originals.set(mesh,source); mesh.material=m;
  }
  return ()=>{for(const [mesh,source] of originals)mesh.material=source;for(const m of copies.values())m.dispose();originals.clear();copies.clear();};
}

// The forklift is one packed body mesh. Weld only coincident source
// positions for component discovery, not the actual geometry. Identify the
// four rim rings and four tire carcasses by their exact measured component
// vertex counts, centers and bounds; reject any partial or ambiguous match.
export function forkliftRegions(mesh: Mesh) {
  const g=mesh.geometry, a=g.attributes.position, index=g.index;
  if (mesh.name!=="Mesh" || mesh.parent?.name!=="Forklift_000" || !opaque(mesh,"Forklift2") ||
      a?.count!==8915 || index?.count!==24600) return;
  const parent=Array.from({length:a.count},(_,i)=>i), keys=new Map<string,number>();
  const find=(i:number):number=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
  const join=(x:number,y:number)=>{parent[find(x)]=find(y);};
  for(let i=0;i<a.count;i++){
    const key=[a.getX(i),a.getY(i),a.getZ(i)].map(x=>Math.round(x*10)).join(",");
    const other=keys.get(key); if(other!==undefined)join(i,other);else keys.set(key,i);
  }
  for(let i=0;i<index.count;i+=3){join(index.getX(i),index.getX(i+1));join(index.getX(i),index.getX(i+2));}
  const parts=new Map<number,number[]>();
  for(let i=0;i<a.count;i++){const root=find(i);let list=parts.get(root);if(!list)parts.set(root,list=[]);list.push(i);}
  const matches=new Map<string,number[]>(), box=new Box3(), point=new Vector3();
  for(const list of parts.values()){
    if(list.length!==198 && list.length!==228)continue;
    box.makeEmpty();for(const i of list)box.expandByPoint(point.fromBufferAttribute(a,i));
    const actual=[...box.getCenter(point).toArray(),...box.getSize(point).toArray()];
    const expected=list.length===198?forkliftRims:forkliftTires;
    const corner=expected.findIndex(row=>row.every((x,i)=>Math.abs(x-actual[i])<3));
    if(corner<0)continue;
    const key=list.length+":"+corner;if(matches.has(key))return;matches.set(key,list);
  }
  if(matches.size!==8)return;
  const region=new Float32Array(a.count*2);
  for(const [key,vertices] of matches)for(const i of vertices)region[2*i+(key.startsWith("198:")?0:1)]=1;
  return new Float32BufferAttribute(region,2);
}

function forkliftFinish(meshes: Mesh[]) {
  const possible=meshes.filter(m=>m.name==="Mesh" && m.parent?.name==="Forklift_000");
  if(possible.length!==1)return;
  const mesh=possible[0], region=forkliftRegions(mesh);
  if(!region)return;
  const geometry=mesh.geometry, original=mesh.material as MeshStandardMaterial;
  const copy=geometry.clone(); copy.setAttribute("wheelFinishRegion",region);
  const m=owned(original);
  machineAlloy(m,{expression:"wheelFinishMask.x",rubber:"wheelFinishMask.y",regionAttribute:true,scale:.000254});
  m.needsUpdate=true;
  mesh.geometry=copy;mesh.material=m;
  let released=false;
  return ()=>{if(released)return;released=true;mesh.geometry=geometry;mesh.material=original;copy.dispose();m.dispose();};
}

export function prepareIndustrialWheelFinish(id:string,...roots:Object3D[]) {
  if(id!=="stage-tatra-815" && id!=="stage-forklift")return;
  const meshes=new Set<Mesh>();for(const root of roots)root.traverse(n=>{if(n instanceof Mesh)meshes.add(n);});
  return id==="stage-tatra-815"?tatraFinish([...meshes]):forkliftFinish([...meshes]);
}
