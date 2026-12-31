import {
  BoxGeometry, CanvasTexture, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial,
  SRGBColorSpace, type Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mountF450Patrol } from "./sierra45.ts";
import { mountTrxPatrol } from "./mesa38.ts";
import { f450PatrolId, trxPatrolId, pickupPatrol, type PickupPatrol } from "../cosmetics/pickupPatrol.ts";
import { fitPatrolLightbar } from "./patrolKit.ts";

// Paired artwork covers 4.2 m by 1.05 m on each flank. Draw the stripes in
// vehicle coordinates and the type facing the reader on both sides.
function sidePrint(tacoma:boolean, unit:string) {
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

function bodyPanel(node:Object3D,tacoma:boolean):node is Mesh & {material:MeshStandardMaterial} {
  if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return false;
  return tacoma ? node.material.name==="Deep Ocean Blue | Metallic flake + clearcoat" :
    node.name==="F150_Body" && node.material.name==="Street_Paint";
}

// Keep the factory material, all texture channels and the garage lighting
// shader. Blend the transparent graphic only onto the outer painted panels.
function markPanels(shell:Object3D, tacoma:boolean, unit:string) {
  const print=sidePrint(tacoma,unit);
  if (!print) return;
  const revert:(()=>void)[]=[];
  shell.traverse(mesh=>{
    if (!bodyPanel(mesh,tacoma)) return;
    const source=mesh.material;
    const frame=new Matrix4();
    for(let n:Object3D|null=mesh;n && n!==shell;n=n.parent) {
      if (n.matrixAutoUpdate) n.updateMatrix();
      frame.premultiply(n.matrix);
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
function brushGuard(frame:Object3D,tacoma:boolean) {
  const x=tacoma ? .527 : .545, z=tacoma ? 2.723 : 2.664, y=tacoma ? .755 : .703;
  const h=tacoma ? .38 : .46;
  const pieces=[];
  for (const sign of [-1,1]) {
    pieces.push(
      new BoxGeometry(.059,.091,.247).translate(sign*x,y,z-.118),
      new BoxGeometry(.054,h+.242,.067).rotateX(-.106).translate(sign*x,y+h/2-.073,z-.017),
      new BoxGeometry(.028,h+.101,.016).rotateX(-.106).translate(sign*x,y+h/2-.028,z+.019),
    );
  }
  for (const [dy,r] of [[.028,.03],[h*.5,.017],[h,.026]]) {
    pieces.push(new CylinderGeometry(r,r,x*2,12).rotateZ(Math.PI/2).translate(0,y+dy,z-.01-.106*dy));
  }
  const guard=new Mesh(mergeGeometries(pieces),new MeshStandardMaterial({
    color:0x242c30,roughness:.43,metalness:.55,
  }));
  for (const piece of pieces) piece.dispose();
  guard.name="Border brush guard";
  frame.add(guard);
  return ()=>{guard.geometry.dispose();guard.material.dispose();};
}

export function mountPickupPatrol(root:Object3D,id:string,parts:PickupPatrol) {
  const kit=pickupPatrol(id);
  if (!kit || !(parts.guard || parts.graphics || parts.lightbar)) return;
  if (id===f450PatrolId) return mountF450Patrol(root,parts,kit.unit);
  if (id===trxPatrolId) return mountTrxPatrol(root,parts,kit.unit);
  const tacoma=id==="review-tacoma-single-cab";
  const shell=root.getObjectByName(tacoma ? "Tacoma_TRD_SingleCab_LongBed" : "F150_Single_Cab");
  if (!shell || shell.parent!==root || shell.getObjectByName("Border Patrol")) return;
  const panel=shell.getObjectByName(tacoma ? "cab_06" : "F150_Body");
  // The brackets have a fixed fit. A replacement cab needs a fresh measurement.
  let measured=false;
  panel?.traverse(node=>{
    if (bodyPanel(node,tacoma) && node.geometry.attributes.position?.count===(tacoma ? 898 : 35636))
      measured=true;
  });
  if (!measured) return;
  const frame=new Group();
  frame.name="Border Patrol";
  const markings=parts.graphics ? markPanels(shell,tacoma,kit.unit) : undefined;
  const guard=parts.guard ? brushGuard(frame,tacoma) : undefined;
  const bar=parts.lightbar ? fitPatrolLightbar(frame,.48,tacoma ? 1.785 : 1.916,tacoma ? .31 : -.10) : undefined;
  shell.add(frame);
  return {
    update(time:number,on:boolean,reduced:boolean) {
      return bar?.update(time,on,reduced) ?? false;
    },
    dispose() {
      frame.removeFromParent();
      bar?.dispose();
      guard?.();
      markings?.();
    },
  };
}
