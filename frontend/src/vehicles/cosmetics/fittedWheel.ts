import {
  CanvasTexture, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Mesh, MeshStandardMaterial,
  Path, RepeatWrapping, Shape, Vector2, type BufferGeometry,
} from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {counts, grooves} from '../../game/heroes/wheelPatterns.ts';
import {treadOf, type Wheel} from '../../game/heroes/wheelStudio.ts';

const turn = Math.PI * 2;
// Points run from the center cap to the outer lip, in the sketch's 35-unit radius.
const blades: Partial<Record<Wheel['rim'], number[]>> = {
  brz:[-2,5,-4,19,-13,33,-10,34,0,19,10,34,13,33,4,19,2,5],
  ae86:[-4,5,-2,34,5,34,4,5], camaro:[-5,5,-7,34,-4,34,-1,5],
  cx30:[-2,5,-6,22,1,34,5,34,-1,22,3,5],
  charger70:[-5,5,-5,18,-12,33,12,33,5,18,5,5],
  mini:[-5,5,-7,25,-2,34,6,34,1,22,5,5],
  skyline34:[-5,5,-6,30,-9,34,9,34,5,31,4,5],
  enforcer:[-2,5,-11,29,-9,34,4,34,2,29,4,5],
  interceptor:[-4,5,-12,33,-7,34,0,22,4,34,13,32,3,5],
  sierra:[-5,5,-10,33,10,33,5,5],
  supra:[-6,5,-4,24,-6,34,1,34,4,22,8,34,11,34,5,19,5,5],
  aero:[-2,4,-9,25,-6,34,-3,34,-4,28,3,32,5,34,7,32,6,5],
  trident:[-9,5,-13,33,15,33,5,21,7,4], rally:[-2,5,-6,28,-6,34,6,34,2,5],
  turbine:[-4,5,-9,21,-6,29,1,34,15,31,5,28,1,22,2,5],
  wire:[-1,5,17,32,18,31,1,5], mesh:[-1,5,12,33,15,32,1,5],
};
function polygon(points:number[]) {
  const shape = new Shape();
  for (let i=0;i<points.length;i+=2) {
    if (!i) shape.moveTo(points[i]/36,points[i+1]/36);
    else shape.lineTo(points[i]/36,points[i+1]/36);
  }
  shape.closePath();
  return shape;
}
function faceGeometry(style:Wheel['rim']) {
  let shape = polygon(blades[style] ?? [-4,5,-4,34,4,34,4,5]);
  if (style==='sierra') shape.holes.push(polygon([-2,16,2,16,4,30,-4,30]));
  if (style==='steel') {
    shape=new Shape();
    shape.absarc(0,0,.92,0,turn,false);
    for (let i=0;i<10;i++) {
      const hole = new Path(), a=i*turn/10;
      hole.absarc(.68*Math.cos(a),.68*Math.sin(a),.14,0,turn,true);
      shape.holes.push(hole);
    }
  }
  const blade=new ExtrudeGeometry(shape,{depth:.065,bevelThickness:.008,bevelSize:.008,bevelSegments:1,curveSegments:6});
  const p=blade.attributes.position;
  for (let i=0;i<p.count;i++) p.setZ(i,p.getZ(i)-.18+.095*Math.hypot(p.getX(i),p.getY(i)));
  blade.computeVertexNormals();
  // Preserve the flat normals on extruded blades while merging with indexed surfaces.
  blade.setIndex(Array.from({length:p.count},(_,i)=>i));
  const pieces:BufferGeometry[]=[lathe([[.21,-.22],[.22,-.09],[.19,-.07],[0,-.07]])];
  const count=style==='steel'?1:counts[style];
  for (let i=0;i<count;i++) {
    const angle=i*turn/count;
    pieces.push(blade.clone().rotateZ(angle));
    if (style==='camaro'||style==='mesh'||style==='wire') {
      pieces.push(blade.clone().rotateY(Math.PI).translate(0,0,-.19).rotateZ(angle));
    }
  }
  return mergeGeometries(pieces);
}
function lathe(points:number[][]) {
  return new LatheGeometry(points.map(([r,z])=>new Vector2(r,z)),64).rotateX(Math.PI/2);
}
// Texture identity depends only on the resolved pattern. Each rig keeps its
// own materials and can be torn down without invalidating another car.
type Pattern = ReturnType<typeof treadOf>;
const treads = new Map<Pattern,{map:CanvasTexture; users:number}>();
function acquireTread(w:Wheel) {
  const tread=treadOf(w);
  const pooled=treads.get(tread);
  if(pooled){ pooled.users++; return pooled.map; }
  if (typeof document==='undefined'||typeof Path2D==='undefined'||tread==='slick') return null;
  const canvas=document.createElement('canvas');
  canvas.width=256;canvas.height=56;
  const ctx=canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,256,56);
  ctx.scale(4,4);ctx.strokeStyle='#292929';ctx.lineWidth=tread==='mud'?5:2;
  ctx.stroke(new Path2D(grooves[tread]));
  const map=new CanvasTexture(canvas);
  map.wrapT=RepeatWrapping;
  map.repeat.y=44;
  map.anisotropy=4;
  treads.set(tread,{map,users:1});
  return map;
}
function releaseTread(pattern:Pattern) {
  const item=treads.get(pattern);
  if(item && --item.users===0){treads.delete(pattern);item.map.dispose();}
}

// Local radius and depth are both one. The hub transform supplies the actual
// model scale. Keep the rolling radius and midpoint fixed as widths change.
export function fittedWheel(w:Wheel, outer:number, depth:number, center:number, widthScale=1) {
  const radius=Math.min(outer*.84, Math.max(outer*.61, {stock:1,brz:1.03,ae86:.98,cx30:.91}[w.tire]));
  const half=depth*w.tireWidth/200*widthScale, lip=w.rimWidth/200*widthScale;
  const roughness={cut:.27,satin:.5,chrome:.1,gloss:.18}[w.finish];
  const parts:BufferGeometry[]=[], materials:MeshStandardMaterial[]=[];
  function add(geometry:BufferGeometry,color:string,metalness=.65,rough=roughness) {
    parts.push(geometry);
    materials.push(new MeshStandardMaterial({color,metalness,roughness:rough}));
  }
  add(faceGeometry(w.rim).scale(radius,radius,1).translate(0,0,center+lip),w.face,w.finish==='chrome'?.94:.6);
  add(lathe([[radius,-lip],[radius,lip],[radius*.96,lip+.01],[radius*.89,lip-.03],[radius*.88,-lip]]).translate(0,0,center),w.lip);
  const bolts:BufferGeometry[]=[lathe([[.09,-.08],[.08,-.04],[0,-.04]])];
  for (let i=0;i<5;i++) bolts.push(new CylinderGeometry(.024,.024,.05,6).rotateX(Math.PI/2)
    .translate(.15,0,-.065).rotateZ(i*turn/5));
  add(mergeGeometries(bolts).scale(radius,radius,1).translate(0,0,center+lip),w.hardware);
  const shoulder=outer-(outer-radius)*.18;
  const wall=(sign:number)=>[[radius*.98,sign*lip*.96],[radius,sign*lip],
    [(radius+shoulder)/2,sign*(half+lip)*.515],[shoulder,sign*half],[outer,sign*half*.84]];
  add(mergeGeometries([lathe(wall(-1)),lathe(wall(1).reverse())]).translate(0,0,center),'#27282b',0,.86);
  if (w.wall!=='black') {
    const t=w.wall==='white'?.32:.08;
    const band=[1-t,1,1+t].map(v=>[radius+(shoulder-radius)*v/2,
      (half+lip)*.515+.005+(v-1)*(v<1?(half+lip)*.515-lip:half-(half+lip)*.515)]);
    add(lathe(band.reverse()).translate(0,0,center),{white:'#eee9d9',red:'#e53326',gold:'#ffc64b'}[w.wall],0,.76);
  }
  const road=lathe([[outer,-half*.84],[outer,half*.84]]).translate(0,0,center);
  // The tread runs around the circumference, across the full contact width.
  const uv=road.attributes.uv;
  for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getY(i),uv.getX(i));
  add(road,'#303134',0,.86);
  const pattern=treadOf(w), tread=acquireTread(w);
  const surface=materials[materials.length-1];
  surface.map=tread;
  // Sample the same greyscale groove map for relief under oblique light.
  if(tread){ surface.bumpMap=tread; surface.bumpScale=.0016; }
  let disposed=false;
  const geometry=mergeGeometries(parts,true);
  return {mesh:new Mesh(geometry,materials), dispose(){
    if(disposed)return;
    disposed=true;
    geometry.dispose();
    if(tread)releaseTread(pattern);
    for (const material of materials) material.dispose();
  }};
}
