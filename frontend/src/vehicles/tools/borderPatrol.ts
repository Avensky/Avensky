import {
  BoxGeometry, CanvasTexture, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial,
  SRGBColorSpace, type Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mountF450Patrol } from "./sierra45.ts";
import { mountTrxPatrol } from "./mesa38.ts";
import { crewPatrolId, f450PatrolId, trxPatrolId, patrolSelected, pickupPatrol, type PickupPatrol } from "../cosmetics/pickupPatrol.ts";
import { needsCrewEquipment } from "../cosmetics/crewEquipment.ts";
import { mountCrewPoliceHardware } from "./crewPoliceHardware.ts";
import { crewFits, crewMounts, seated, type CrewFit, type GuardFit, type RoofFit } from "../cosmetics/crewPatrolFit.ts";
import { fitPatrolLightbar } from "./patrolKit.ts";

// Paired artwork covers 4.2 m by 1.05 m on each flank. Draw the stripes in
// vehicle coordinates and the type facing the reader on both sides.
function sidePrint(tacoma:boolean, unit:string, police:boolean) {
  const canvas=globalThis.document?.createElement("canvas");
  const ctx=canvas?.getContext("2d");
  if (!ctx) return;
  canvas.width=1024;
  canvas.height=512;
  const door=tacoma ? 261 : 330;
  const green=tacoma ? "#00634f" : "#245742";
  const trim=tacoma ? "#6ee2c5" : "#e9b355";
  for (const right of [false,true]) {
    ctx.save();
    ctx.translate(right ? 1024 : 0,right ? 256 : 0);
    if (right) ctx.scale(-1,1);
    if (police) {
      // Follow the crease over the rear wheel. Leave the handles clear and
      // reset the reflection before lettering the opposite pair of doors.
      const stripe=(color:string,offset:number)=>{
        ctx.fillStyle=color;
        ctx.beginPath();
        ctx.moveTo(164,190+offset);
        for (const [x,y] of [[216,106],[680,106],[760,49],[940,49],[906,72],[784,72],[620,190]])
          ctx.lineTo(x,y+offset);
        ctx.closePath();
        ctx.fill();
      };
      stripe("#0b213e",13);
      stripe("#56bbea",9);
      stripe("#f3f7fb",0);
      const sign=right ? -1 : 1;
      if (right) ctx.scale(-1,1);
      ctx.textAlign="center";
      ctx.fillStyle="#112c4a";
      ctx.font="bold 19px Arial, sans-serif";
      ctx.fillText("A V E N S K Y",sign*door,126,156);
      ctx.font="italic 900 50px Arial, sans-serif";
      ctx.fillText("POLICE",sign*door,174,198);
      ctx.font="italic 900 58px Arial, sans-serif";
      ctx.fillText(unit,sign*(door+222),168,90);
      ctx.restore();
      continue;
    }
    const band=(color:string, offset:number)=>{
      ctx.fillStyle=color;
      ctx.beginPath();
      for (const [x,y] of [[door-166,192],[door-120,85],[door+116,85],[door+195,127],
        [door+259,127],[729,37],[922,37],[895,60],[735,60],[door+269,192]])
        ctx.lineTo(x,y+offset);
      ctx.closePath();
      ctx.fill();
    };
    band(trim,10);
    band(green,0);
    ctx.fillStyle=trim;
    ctx.beginPath();
    ctx.moveTo(door-159,87);
    ctx.lineTo(door-132,87);
    ctx.lineTo(door-178,192);
    ctx.lineTo(door-205,192);
    ctx.fill();
    if (right) ctx.scale(-1,1);
    const side=right ? -1 : 1;
    ctx.textAlign="center";
    ctx.fillStyle="#fffcf4";
    ctx.font="bold 30px Arial, sans-serif";
    ctx.fillText("B O R D E R",side*door,125,176);
    ctx.font="italic 900 45px Arial, sans-serif";
    ctx.fillText("PATROL",side*door,169,196);
    ctx.font="bold 28px Arial, sans-serif";
    ctx.fillStyle=trim;
    ctx.fillText("BP "+unit,side*(door+246),166,84);
    ctx.restore();
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function bodyPanel(node:Object3D,tacoma:boolean,crew?:CrewFit):node is Mesh & {material:MeshStandardMaterial} {
  if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return false;
  if (crew) return Object.hasOwn(crew.panels,node.name) && node.material.name===crew.paint;
  return tacoma ? node.material.name==="Deep Ocean Blue | Metallic flake + clearcoat" :
    node.name==="F150_Body" && node.material.name==="Street_Paint";
}

// Keep the factory material, all texture channels and the garage lighting
// shader. Blend the transparent graphic only onto the outer painted panels.
function markPanels(shell:Object3D, tacoma:boolean, unit:string, police:boolean, crew?:CrewFit) {
  const print=sidePrint(tacoma,unit,police);
  if (!print) return;
  const revert:(()=>void)[]=[];
  shell.traverse(mesh=>{
    if (!bodyPanel(mesh,tacoma,crew)) return;
    const source=mesh.material;
    const frame=new Matrix4();
    for(let n:Object3D|null=mesh;n && n!==shell;n=n.parent) {
      if (n.matrixAutoUpdate) n.updateMatrix();
      frame.premultiply(n.matrix);
    }
    // Use one print and one shader across cab lengths. On the crew artwork
    // the front door title is centered at pixel 330 of the 1024-wide sheet.
    if (crew) {
      const title=1.7-4.2*330/1024;
      frame.premultiply(new Matrix4().makeTranslation(0,.385-crew.base,title-crew.door));
      frame.premultiply(new Matrix4().makeScale(.82/crew.edge,1,1));
    }
    // Leave the roof, hood and other panels outside the artwork untouched.
    const box=mesh.geometry.boundingBox?.clone().applyMatrix4(frame);
    if (box && (box.min.z>1.7 || box.max.z< -2.5 || box.min.y>1.435 ||
        box.max.y<.385 || (box.min.x>-.82 && box.max.x<.82))) return;
    const coat=source.clone();
    const key=source.customProgramCacheKey();
    coat.customProgramCacheKey=()=>key+"|border-patrol";
    coat.onBeforeCompile=function(shader,renderer) {
      source.onBeforeCompile.call(this,shader,renderer);
      shader.uniforms.borderFrame={value:frame};
      shader.uniforms.borderArt={value:print};
      shader.vertexShader="uniform mat4 borderFrame; varying vec3 borderPoint;\n"+
        shader.vertexShader.replace("#include <begin_vertex>",`
          #include <begin_vertex>
          borderPoint=(borderFrame*vec4(position,1.)).xyz;
        `);
      shader.fragmentShader="uniform sampler2D borderArt; varying vec3 borderPoint;\n"+
        shader.fragmentShader.replace("#include <color_fragment>",`
          #include <color_fragment>
          float u = (1.7 - borderPoint.z) / 4.2;
          float v = (borderPoint.y - .385) / 1.05;
          vec2 sheet = borderPoint.x>0. ? vec2(u, .5 + .5*v) : vec2(1.-u,.5*v);
          vec4 ink = texture2D(borderArt, sheet);
          if (abs(borderPoint.x) > .82 && v>0. && v<1.)
            diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a);
        `);
    };
    mesh.material=coat;
    revert.push(()=>{ mesh.material=source; coat.dispose(); });
  });
  return ()=>{
    for (const restore of revert) restore();
    print.dispose();
  };
}

// The mounting arms seat on the front bumper, outside the optional turbo
// mouths. Keep the factory headlamp and turn signal faces uncovered.
function brushGuard(frame:Object3D,tacoma:boolean,fit?:GuardFit) {
  const {x,y,z,h}=fit ?? (tacoma ? {x:.527, y:.755, z:2.723, h:.38} : {x:.545, y:.703, z:2.664, h:.46});
  // Stock bumper surfaces vary by socket. Sink the pads just 9 mm at their center.
  const depth=fit ? z-fit.anchor+.0145 : .247;
  const pieces=[];
  for (const sign of [-1,1]) {
    pieces.push(
      new BoxGeometry(.059,.091,depth).translate(sign*x,y,z+.0055-depth/2),
      new BoxGeometry(.054,h+.242,.067).rotateX(-.106).translate(sign*x,y+h/2-.073,z-.017),
      new BoxGeometry(.028,h+.101,.016).rotateX(-.106).translate(sign*x,y+h/2-.028,z+.019),
    );
  }
  for (const [dy,r] of [[.028,.03],[fit?.middle ?? h*.5,.017],[h,.026]]) {
    pieces.push(new CylinderGeometry(r,r,x*2,12).rotateZ(Math.PI/2).translate(0,y+dy,z-.01-.106*dy));
  }
  const guard=new Mesh(mergeGeometries(pieces),new MeshStandardMaterial({
    color:0x242c30,roughness:.43,metalness:.55,
  }));
  for (const piece of pieces) piece.dispose();
  guard.name="Border brush guard";
  frame.add(guard);
  return guard;
}

export function mountPickupPatrol(root:Object3D,id:string,parts:PickupPatrol,equipment?:Object3D) {
  const kit=pickupPatrol(id);
  if (!kit || !(parts.guard || parts.graphics || parts.lightbar)) return;
  if ((parts.policeGuard || parts.policeLightbar || parts.policeGraphics) && id!==crewPatrolId) return;
  if (id===f450PatrolId) return mountF450Patrol(root,parts,kit.unit);
  if (id===trxPatrolId) return mountTrxPatrol(root,parts,kit.unit);
  const tacoma=id==="review-tacoma-single-cab";
  const crew=crewFits.get(id);
  const mounts=crew && crewMounts(root,crew,parts);
  const shell=crew ? mounts?.shell : singleCab(root,tacoma);
  if (!shell) return;
  const roof:RoofFit=mounts?.roof ?? [.48,tacoma ? 1.785 : 1.916,tacoma ? .31 : -.10];
  const markings=parts.graphics ? markPanels(shell,tacoma,kit.unit,!!parts.policeGraphics,crew) : undefined;
  if (crew && parts.graphics && !markings) return;
  const frame=new Group();
  frame.name="Border Patrol";
  // Leave a requested police slot empty while its asset loads. Never briefly
  // fit the Ridge bar over the donor, or mask a failed download with a swap.
  const hardware=mounts?.frontReady && !mounts.frontReady() ? {...parts,guard:false} : parts;
  const guard=patrolSelected(hardware,"guard") ? brushGuard(frame,tacoma,mounts?.guard) : undefined;
  const bar=patrolSelected(parts,"lightbar") ? fitPatrolLightbar(frame,...roof) : undefined;
  const police=equipment && needsCrewEquipment(id,hardware) ? mountCrewPoliceHardware(frame,equipment,hardware) : undefined;
  if (!frame.children.length && !markings) return;
  const lights=frame.getObjectByName("Patrol lightbar");
  shell.add(frame);
  let active=true;
  return {
    update(time:number,on:boolean,reduced:boolean) {
      if (!active) return false;
      const supported=mounts?.frontReady?.() ?? true;
      if (mounts?.cabReady) {
        frame.visible=mounts.cabReady() && seated(frame,shell);
        if (guard) guard.visible=frame.visible && supported && seated(guard,frame);
        if (lights) lights.visible=frame.visible && seated(lights,frame);
      }
      if (guard && mounts?.guardReady) guard.visible=mounts.guardReady();
      if (lights && mounts?.barReady) lights.visible=mounts.barReady();
      // A donor guard and a Ridge lightbar can be installed together.
      const flashing=police?.update(time,on,reduced,supported);
      return bar?.update(time,on && !!lights?.visible,reduced) ?? flashing ?? false;
    },
    dispose() {
      if (!active) return;
      active=false;
      frame.removeFromParent();
      police?.dispose();
      bar?.dispose();
      guard?.geometry.dispose();
      guard?.material.dispose();
      markings?.();
    },
  };
}

function singleCab(root:Object3D,tacoma:boolean) {
  const shell=root.getObjectByName(tacoma ? "Tacoma_TRD_SingleCab_LongBed" : "F150_Single_Cab");
  if (!shell || shell.parent!==root || shell.getObjectByName("Border Patrol")) return;
  const panel=shell.getObjectByName(tacoma ? "cab_06" : "F150_Body");
  // The brackets have a fixed fit. A replacement cab needs a fresh measurement.
  let measured=false;
  panel?.traverse(node=>{
    if (bodyPanel(node,tacoma) && node.geometry.attributes.position?.count===(tacoma ? 898 : 35636))
      measured=true;
  });
  return measured ? shell : undefined;
}
