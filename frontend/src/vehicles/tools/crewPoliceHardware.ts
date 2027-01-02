import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { seated } from "../cosmetics/crewPatrolFit.ts";
import { patrolSelected, type PickupPatrol } from "../cosmetics/pickupPatrol.ts";

// The donor has solid, untextured lens covers. Place two rows of emitters
// behind each vertical face in cab metres. Fade to their average brightness
// once the spacing is subpixel so the distant bar does not shimmer.
function fitLens(lens:MeshStandardMaterial) {
  lens.customProgramCacheKey=()=>"crew-police-lens";
  lens.onBeforeCompile=shader=>{
    const vary="varying vec4 crewLens;\n";
    shader.vertexShader=vary+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      crewLens=vec4(position.x,position.y-1.999,position.z-.395,abs(normal.y));
    `);
    shader.fragmentShader=vary+shader.fragmentShader.replace("#include <emissivemap_fragment>",`
      #include <emissivemap_fragment>
      float column=(abs(crewLens.x)+.141-abs(crewLens.z))/.029;
      float row=abs(crewLens.y)/.025;
      vec2 cell=vec2(fract(column),row)-.5;
      float bulb=1.-smoothstep(.12,.44,length(cell));
      float visibleDetail=1.-smoothstep(.2,.8,max(fwidth(column),fwidth(row)));
      float power=mix(1.,.19+4.2*bulb,visibleDetail)*(1.-.88*crewLens.w);
      totalEmissiveRadiance*=power;
      diffuseColor.rgb*=mix(.76,.54+.46*bulb,visibleDetail);
    `);
  };
}

// Independently reject incomplete groups. In particular, do not install
// floating lenses when the housing or its mounting pads are missing.
type Part = readonly [material:string, vertices:number, indices:number];
const guardParts:Part[]=[["CrewGuardFrame",2828,7206],["CrewGuardMount",887,1536]];
const barParts:Part[]=[["CrewBarHousing",2779,4782],["CrewBarPads",442,768],
  ["CrewLensRed",2525,3921],["CrewLensBlue",2543,3804],["CrewBarOptics",228,1176]];

function attach(frame:Object3D, source:Object3D, name:string, parts:Part[]) {
  const group=source.getObjectByName(name);
  if (!group?.visible || !seated(group,source) || group.children.length!==parts.length) return;
  for (const [material,vertices,indices] of parts) {
    const mesh=group.getObjectByName(material+"Part");
    if (!(mesh instanceof Mesh) || !mesh.visible || !seated(mesh,group) ||
        !(mesh.material instanceof MeshStandardMaterial) || mesh.material.name!==material ||
        mesh.geometry.attributes.position?.count!==vertices || mesh.geometry.index?.count!==indices) return;
  }
  const copy=group.clone();
  const children=copy.children.slice();
  frame.add(copy);
  const supported=(part:Object3D)=>part.visible && seated(part,copy);
  return {copy,refresh(ready=true) {
    copy.visible=ready && frame.visible && seated(copy,frame) && children.every(supported);
    return copy.visible;
  }};
}

// The two brackets are already in the common cab space of both Raptor tiers.
// Only the requested groups leave the source scene. Clone animated materials
// per truck so a parked copy can be dark while a driven copy is lit.
export function mountCrewPoliceHardware(frame:Object3D, source:Object3D, parts:PickupPatrol) {
  const guard=patrolSelected(parts,"guard",true) ? attach(frame,source,"CrewPoliceGuard",guardParts) : undefined;
  const bar=patrolSelected(parts,"lightbar",true) ? attach(frame,source,"CrewPoliceLightbar",barParts) : undefined;
  if (!guard && !bar) return;

  const red:MeshStandardMaterial[]=[], blue:MeshStandardMaterial[]=[];
  bar?.copy.traverse(node=>{
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const side=node.material.name==="CrewLensRed" ? red : node.material.name==="CrewLensBlue" ? blue : undefined;
    if (!side) return;
    const lens=node.material.clone();
    lens.emissive.setHex(side===red ? 0xff1428 : 0x146bff);
    lens.emissiveIntensity=0;
    fitLens(lens);
    node.material=lens;
    side.push(lens);
  });
  return {
    update(time:number,on:boolean,reduced:boolean,bumperReady:boolean) {
      guard?.refresh(bumperReady);
      if (!bar) return false;
      const lit=bar.refresh() && on;
      const mix=reduced ? .5 : .5+.5*Math.cos(time*Math.PI*3);
      for (const lens of red) lens.emissiveIntensity=lit ? .2+2*mix : 0;
      for (const lens of blue) lens.emissiveIntensity=lit ? .2+2*(1-mix) : 0;
      return lit && !reduced;
    },
    dispose() {
      for (const lens of [...red,...blue]) {
        lens.emissiveIntensity=0;
        lens.dispose();
      }
    },
  };
}
