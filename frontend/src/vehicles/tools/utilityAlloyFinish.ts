import { Box3, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";
import { prepareIndustrialWheelFinish } from "./industrialWheelFinish.ts";
import { finishRegisteredAlloy, machineAlloy } from "./fleetFinish.ts";

type Match = { material: string; vertices: number; indices: number; count: number };
const pickup = new Map([
  ["review-cars3-ford-f-150-raptor", "Street_Alloy"], ["review-f450-platinum", "Street_Alloy"],
  ["review-colorado-z71", "Street_Alloy"], ["review-f150-raptor-crew", "Street_Alloy"],
  ["review-silverado-centennial", "Alloy"], ["review-cars3-2021-ram-1500-trx", "Alloy"],
  ["review-tacoma-single-cab", "Satin graphite alloy wheels"],
  ["review-tacoma-baja-sprint", "Satin graphite alloy wheels"],
  ["review-strand-rescue-08", "Satin graphite alloy wheels"],
  ["review-w09-wrecker", "AV08_Road_Dark"], ["review-w09-trx-recovery", "AV08_Road_Dark"],
]);
const atlasSlots: Record<string, Match[]> = {
  "stage-city-bus": [{material:"CityBus01",vertices:218,indices:666,count:2},{material:"CityBus01",vertices:215,indices:702,count:2}],
  "stage-garbage-truck": [{material:"GarbageTruck01",vertices:194,indices:546,count:4},{material:"GarbageTruck01",vertices:218,indices:624,count:2}],
  "stage-heavy-truck-01": [{material:"BigTruck0102",vertices:169,indices:528,count:6},{material:"BigTruck0101",vertices:186,indices:624,count:2},{material:"BigTruck0101",vertices:210,indices:600,count:2}],
  "stage-heavy-truck-02": [{material:"BigTruck02",vertices:203,indices:606,count:2},{material:"BigTruck02",vertices:242,indices:750,count:2}],
  "stage-heavy-truck-03": [{material:"BigTruck03",vertices:213,indices:666,count:4},{material:"BigTruck03",vertices:228,indices:714,count:2}],
  "stage-medium-truck": [{material:"MediumTruck01",vertices:190,indices:594,count:2},{material:"MediumTruck01",vertices:215,indices:702,count:2}],
  "stage-van": [{material:"Van01",vertices:159,indices:504,count:4}],
};
const ambulance = [
  {material:"Material_52",vertices:1837,indices:4674,count:1,part:"wheel_lb"},
  {material:"Material_56",vertices:1276,indices:3114,count:1,part:"wheel_lf"},
  {material:"Material_50",vertices:1837,indices:4674,count:1,part:"wheel_rb"},
  {material:"Material_54",vertices:1249,indices:3114,count:1,part:"wheel_rf"},
];
const truckCorner = /^Wheel_(Front|Rear)_(Left|Right)(?:_|$)/i;
const av08Corner = /^AV08_([FR][LR])_Wheel(?:_|$)/i;

function ancestor(mesh: Object3D, match: RegExp) {
  for (let p: Object3D | null = mesh; p; p = p.parent) {
    const found = match.exec(p.name);
    if (found) return found;
  }
}
function same(mesh: Mesh, rule: Match) {
  return (mesh.material as MeshStandardMaterial).name === rule.material &&
    mesh.geometry.attributes.position?.count === rule.vertices && mesh.geometry.index?.count === rule.indices;
}

// Shared atlases have bright alloy in the center and dark rubber around it.
// The radial and luminance gates intentionally omit the dark center hardware,
// sidewalls, tire tread and the ambulance's non-facing dual-wheel surfaces.
// Outside the mask the original shader's PBR values and radiance are unchanged.
function atlasMask(mesh: Mesh, ems: boolean) {
  const attr=mesh.geometry.attributes.position;
  if (!attr || !mesh.geometry.attributes.uv) return;
  const box = new Box3();
  const point = new Vector3();
  for (let i=0;i<attr.count;i++) box.expandByPoint(point.fromBufferAttribute(attr,i));
  const center=box.getCenter(new Vector3()), size=box.getSize(new Vector3());
  const radius=Math.max(size.y,size.z)/2;
  if (!Number.isFinite(radius) || radius<=0 || size.x>=radius*(ems?1.5:1.85) || Math.abs(size.y-size.z)>radius*.15) return;
  const fmt=(n:number)=>n.toFixed(8);
  const r="(length(alloyPosition.yz-vec2("+fmt(center.y)+","+fmt(center.z)+"))/"+fmt(radius)+")";
  const luma="dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))";
  const radial=ems ? "smoothstep(.20,.24,"+r+")*(1.-smoothstep(.51,.56,"+r+"))" :
    "smoothstep(.13,.21,"+r+")*(1.-smoothstep(.56,.63,"+r+"))";
  const outside=ems ? "*smoothstep(.06,.14,(alloyPosition.x-("+fmt(center.x)+"))/"+fmt(radius)+")" : "";
  return { expression: radial+"*smoothstep(.065,.20,"+luma+")"+outside, scale: .50/radius };
}

export function prepareUtilityAlloys(id: string, ...roots: Object3D[]) {
  if(id==="stage-tatra-815" || id==="stage-forklift")return prepareIndustrialWheelFinish(id,...roots);
  const slot=pickup.get(id), atlas=atlasSlots[id], ems=id==="stage-silverado-ambulance", semi=id==="stage-semi-truck-white-trailer";
  if (!slot && !atlas && !ems && !semi) return;
  const meshes = new Set<Mesh>();
  for (const root of roots) root.traverse(node=>{
    if (node instanceof Mesh && node.material instanceof MeshStandardMaterial &&
        !node.material.transparent && !node.material.alphaMap && !node.material.alphaTest && !node.material.emissiveMap) meshes.add(node);
  });
  const chosen: Mesh[]=[];
  if (slot) {
    const corners=new Set<string>();
    for (const mesh of meshes) {
      if ((mesh.material as MeshStandardMaterial).name!==slot) continue;
      const found=ancestor(mesh,slot==="AV08_Road_Dark"?av08Corner:truckCorner);
      if (!found) continue;
      if (slot==="AV08_Road_Dark" && !same(mesh,{material:slot,vertices:2108,indices:6126,count:4})) continue;
      if (slot==="Satin graphite alloy wheels" && !same(mesh,{material:slot,vertices:699,indices:1878,count:4})) continue;
      corners.add(found.slice(1).join("/").toLowerCase()); chosen.push(mesh);
    }
    if (chosen.length!==4 || corners.size!==4) return;
  } else if (semi) {
    for (const mesh of meshes) if ((mesh.material as MeshStandardMaterial).name==="TR2x_002_rim" &&
      mesh.geometry.attributes.position?.count===38252) chosen.push(mesh);
    // On the road the existing packed-wheel splitter keeps shared vertices and
    // divides only the index buffer, including the separately stowed spares.
    if (!chosen.length || chosen.reduce((n,m)=>n+(m.geometry.index?.count??0),0)!==171900) return;
  } else {
    for (const rule of ems ? ambulance : atlas!) {
      const matched=[...meshes].filter(mesh=>same(mesh,rule) && (ems
        ? !!ancestor(mesh,new RegExp("^"+("part" in rule ? rule.part : "")+"$"))
        : /^Wheel[FB][LR]/i.test(mesh.name)));
      if (matched.length!==rule.count) return;
      chosen.push(...matched);
    }
  }
  if (new Set(chosen).size!==chosen.length) return;
  const masks=new Map<Mesh, NonNullable<ReturnType<typeof atlasMask>>>();
  if (atlas || ems) for (const mesh of chosen) {
    if (!(mesh.material as MeshStandardMaterial).map) return;
    const mask=atlasMask(mesh,ems);
    if (!mask) return;
    masks.set(mesh,mask);
  }
  const originals=new Map<Mesh, MeshStandardMaterial>();
  const copies=new Map<MeshStandardMaterial,Map<string,MeshStandardMaterial>>();
  for (const mesh of chosen) {
    const original=mesh.material as MeshStandardMaterial, mask=masks.get(mesh);
    const key=mask ? mask.expression+":"+mask.scale : "solid";
    let variants=copies.get(original);
    if (!variants) copies.set(original,variants=new Map());
    let material=variants.get(key);
    if (!material) {
      material=original.clone(); material.onBeforeCompile=original.onBeforeCompile;
      const program=original.customProgramCacheKey();
      material.customProgramCacheKey=()=>program;
      if (mask) { machineAlloy(material,mask); material.needsUpdate=true; }
      else finishRegisteredAlloy(material);
      variants.set(key,material);
    }
    originals.set(mesh,original); mesh.material=material;
  }
  return ()=>{
    for (const [mesh,material] of originals) mesh.material=material;
    for (const variants of copies.values()) for(const material of variants.values()) material.dispose();
    originals.clear(); copies.clear();
  };
}
