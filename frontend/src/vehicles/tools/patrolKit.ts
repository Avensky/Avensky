import { BoxGeometry, CanvasTexture, Group, Matrix4, Mesh, MeshStandardMaterial,
  SRGBColorSpace, Vector3, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mountLicensePlate, patrolUnits } from "../cosmetics/licensePlate.ts";
import { createPatrolBeacons } from "./patrolBar.ts";

// Surveyed in the normalized vehicle frame, in metres. These are visual
// variants of existing road cars. Ownership and handling stay with the donor.
export const patrolKits = new Map([
  ["review-camry-xv70-hybrid", {
    label: "City patrol", paint: "EX_CarPaint", doors: ["Mesh074_2","Mesh073_3","Mesh072_5","Mesh071_5"],
    feet: .515, roof: 1.405, z: -.15, belt: .609, center: -.238,
  }],
  ["review-fortuner-sigma4", {
    label: "Patrol SUV", paint: "Ext_CarPaint", doors: ["Mesh034_9","Mesh035","Mesh042_4","Mesh043_1"],
    feet: .415, roof: 1.747, z: -.15, belt: .826, center: -.209,
  }],
]);

const navy = "#092039", cream = "#f3f6ee", teal = "#118c94", gold = "#efbb65";

function doorPrint(unit: string) {
  const canvas = globalThis.document?.createElement("canvas");
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;
  canvas.width = 2048;
  canvas.height = 512;
  ctx.fillStyle = cream;
  ctx.fillRect(0,0,2048,512);
  ctx.fillStyle = navy;
  ctx.fillRect(0,404,2048,108);
  ctx.fillStyle = teal;
  ctx.fillRect(0,372,2048,32);
  ctx.fillStyle = gold;
  ctx.fillRect(0,414,2048,10);
  ctx.save();
  ctx.translate(376,212);
  ctx.fillStyle = navy;
  ctx.beginPath();
  for(let i=0;i<14;i++){
    const angle=i*Math.PI/7, radius=i%2 ? 100 : 138;
    ctx.lineTo(Math.sin(angle)*radius,-Math.cos(angle)*radius);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = gold;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(0,0,78,0,2*Math.PI);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = cream;
  ctx.font = "italic 900 76px Arial, sans-serif";
  ctx.fillText("AV",0,26);
  ctx.restore();
  ctx.fillStyle = navy;
  ctx.font = "900 62px Arial, sans-serif";
  ctx.fillText("A V E N S K Y",563,149);
  ctx.font = "italic 900 220px Arial, sans-serif";
  ctx.fillText("POLICE",540,327,890);
  ctx.fillStyle = teal;
  ctx.fillRect(1460,113,7,211);
  ctx.fillStyle = navy;
  ctx.font = "900 123px Arial, sans-serif";
  ctx.fillText(unit,1502,231);
  ctx.font = "bold 43px Arial, sans-serif";
  ctx.fillText("SAN DIEGO",1504,302,231);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function fitPatrolLightbar(root: Object3D, feet: number, roof: number, z: number) {
  const frame = new Group();
  frame.name = "Patrol lightbar";
  const deck = roof + .054;
  const box = (x:number, y:number, w:number, h:number, depth:number) =>
    new BoxGeometry(w,h,depth).translate(x,y,z);
  const parts = [box(0,deck,1.137,.026,.205),box(0,deck+.068,1.125,.014,.189),
    box(0,deck+.036,.19,.055,.181)];
  for (const s of [-1,1]) {
    parts.push(box(s*feet,roof+.016,.083,.058,.126));
    for (let i=0;i<=4;i++) parts.push(box(s*(.094+i*.116),deck+.036,.012,.055,.186));
  }
  const housing = new Mesh(mergeGeometries(parts), new MeshStandardMaterial({
    color: 0x171f28, metalness:.65, roughness:.32,
  }));
  parts.forEach(p=>p.dispose());
  frame.add(housing);
  const points: [number[],number[]] = [[],[]];
  const lenses = points.map((side,i)=>{
    const geometry=box((i?1:-1)*.326,deck+.037,.46,.048,.18);
    const lens=new Mesh(geometry,new MeshStandardMaterial({
      color:i?0x103472:0x771527, metalness:.22, roughness:.2,
    }));
    const vertex=new Vector3();
    for(let j=0;j<geometry.index!.count;j++){
      vertex.fromBufferAttribute(geometry.attributes.position,geometry.index!.getX(j));
      side.push(vertex.x,vertex.y,vertex.z);
    }
    frame.add(lens);
    return lens;
  });
  const beacons=createPatrolBeacons(frame,points);
  root.add(frame);
  return {
    update:beacons.update,
    dispose(){
      frame.removeFromParent();
      beacons.dispose();
      for (const m of [housing,...lenses]) {m.material.dispose();m.geometry.dispose();}
    },
  };
}

export function mountPatrolKit(root:Object3D, id:string, customPaint=false) {
  const fit=patrolKits.get(id);
  if (!fit) return;
  const panels: Mesh[] = [];
  root.traverse(m=>{
    if (m instanceof Mesh && m.material instanceof MeshStandardMaterial && m.material.name===fit.paint)
      panels.push(m);
  });
  if (!fit.doors.every(name=>panels.some(m=>m.name===name))) return;
  const print=doorPrint(patrolUnits.get(id)!);
  if (!print) return;
  // In game the player registration is owned by the vehicle, independent of kit swaps.
  const plate=root.getObjectByName("custom-rear-plate") ? undefined : mountLicensePlate(root,id,{});
  const bar=fitPatrolLightbar(root,fit.feet,fit.roof,fit.z);
  const reset: (()=>void)[] = [];
  for(const panel of panels){
    const door=fit.doors.includes(panel.name);
    if (!door && customPaint) continue;
    const source=panel.material;
    if (!(source instanceof MeshStandardMaterial)) continue;
    const coat=source.clone();
    coat.color.set(door ? "#ffffff" : navy);
    coat.metalness=.25;
    coat.roughness=.29;
    coat.onBeforeCompile=source.onBeforeCompile;
    coat.customProgramCacheKey=source.customProgramCacheKey;
    if (door) {
      // Project the artwork once in the closed-door frame. The shader uses
      // local coordinates so the print moves with the door and never mirrors.
      const local = new Matrix4();
      for(let n:Object3D|null=panel;n && n!==root;n=n.parent){
        if (n.matrixAutoUpdate) n.updateMatrix();
        local.premultiply(n.matrix);
      }
      coat.map=print;
      const key=source.customProgramCacheKey();
      coat.customProgramCacheKey=()=>key+"|patrol-doors";
      coat.onBeforeCompile=function(shader,renderer){
        source.onBeforeCompile.call(this,shader,renderer);
        shader.uniforms.patrolFrame={value:local};
        shader.uniforms.patrolCenter={value:new Vector3(0,fit.belt,fit.center)};
        shader.vertexShader=`uniform mat4 patrolFrame;
          uniform vec3 patrolCenter;
        `+shader.vertexShader.replace("#include <uv_vertex>",`
          #include <uv_vertex>
          vec3 pPatrol = (patrolFrame * vec4(position,1.)).xyz - patrolCenter;
          vMapUv = vec2(.5 - sign(pPatrol.x)*pPatrol.z/2.06, .5 + pPatrol.y/.515);
        `);
      };
    }
    panel.material=coat;
    reset.push(()=>{panel.material=source;coat.dispose();});
  }
  return {
    update(time:number, on:boolean, reduced:boolean) {
      plate?.setNight(on);
      return bar.update(time,on,reduced);
    },
    dispose() {
      bar.dispose();
      plate?.dispose();
      for(const restore of reset)restore();
      print.dispose();
    },
  };
}
