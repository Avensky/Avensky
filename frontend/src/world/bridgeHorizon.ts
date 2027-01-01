import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, LineBasicMaterial,
  LineSegments, Mesh, MeshBasicMaterial, Vector3, type Scene } from "three";
import { islandBoundDeck } from "../worldBuilder/roads/bridgeGrade.ts";
import { bayLaneProfiles } from "../worldBuilder/roads/bayLaneProfiles.ts";
import trace from "../worldBuilder/roads/coronadoTrace.json" with {type:"json"};
import { coastHeight } from "./regionalRelief.ts";

const fade=(from:number,to:number,x:number)=>{
  const t=Math.min(1,Math.max(0,(x-from)/(to-from)));
  return t*t*(3-2*t);
};

// Draw the charted curve and its fitted crest as a distant silhouette.
// Four-sided deck rows retain the same angular width in the drive camera.
// The thin girder edge and pier strokes cover one pixel at long range.
export function createBridgeHorizon() {
  const guide=islandBoundDeck(trace.bridge);
  const crest=guide.reduce((best,p,i)=>p[1]>guide[best][1]?i:best,0);
  // The guide has 10 m stations. Fit the two 660 ft openings around
  // the channel crest, and the adjoining 550 ft span and shorter approaches.
  // https://www.opacengineers.com/projects/Coronado
  const piers=new Set([crest-30,crest-10,crest+10,crest+27]);
  for(let i=crest-38;i>0;i-=8)piers.add(i);
  for(let i=crest+35;i<guide.length-1;i+=8)piers.add(i);
  const stations=guide.map((_,i)=>i).filter(i=>i%4===0 || piers.has(i) || i===guide.length-1);
  const rows=stations.map(i=>guide[i]);
  const halfWidth=bayLaneProfiles.coronado.width/2;
  const vertices:number[]=[], colors:number[]=[], rowIds:number[]=[];
  const deck:number[]=[], edges:number[]=[];
  function point(x:number,y:number,z:number,row:number) {
    const id=vertices.length/3;
    vertices.push(x,y,z);colors.push(1,1,1,0);rowIds.push(row);
    return id;
  }
  function face(a:number,b:number,c:number,d:number) { deck.push(a,b,c,a,c,d); }
  for(const [i,[x,y,z]] of rows.entries()) {
    const prev=rows[Math.max(0,i-1)],next=rows[Math.min(i+1,rows.length-1)];
    const dx=next[0]-prev[0],dz=next[2]-prev[2],length=Math.hypot(dx,dz);
    const acrossX=halfWidth*dz/length, acrossZ=-halfWidth*dx/length;
    const base=i*4;
    const girderDepth=3+6*fade(54,70,y);
    for(const sign of [-1,1]) {
      point(x+sign*acrossX,y+1.04,z+sign*acrossZ,i);
      point(x+sign*acrossX,y-girderDepth,z+sign*acrossZ,i);
    }
    if(i===0)continue;
    face(base-4,base-2,base+2,base);
    face(base-4,base,base+1,base-3);
    face(base-2,base-1,base+3,base+2);
    edges.push(base-4,base);
  }
  // Lower portions of approach piers disappear into the island terrain.
  for(const [i,[x,y,z]] of rows.entries()) {
    if(!piers.has(stations[i]))continue;
    const ground=Math.max(0,coastHeight(x,z));
    if(ground>=y-4)continue;
    edges.push(point(x,ground,z,i),point(x,y-3-6*fade(54,70,y),z,i));
  }
  const pos=new BufferAttribute(new Float32Array(vertices),3);
  const tint=new BufferAttribute(new Float32Array(colors),4);
  function geometry(indices:number[]) {
    const g=new BufferGeometry();
    g.setAttribute("position",pos);g.setAttribute("color",tint);g.setIndex(indices);
    return g;
  }
  const surface=new Mesh(geometry(deck),new MeshBasicMaterial({
    side:DoubleSide,vertexColors:true,transparent:true,depthWrite:false,fog:false,toneMapped:false,
  }));
  surface.material.forceSinglePass=true;
  const outline=new LineSegments(geometry(edges),new LineBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,fog:false,toneMapped:false,
  }));
  const group=new Group();
  group.name="Coronado Bridge distant deck";
  group.add(surface,outline);
  // Three sorts groupOrder before renderOrder. Keep the group at the
  // mountain band's group order so the distant terrain draws first.
  for(const object of [surface,outline]) {
    object.renderOrder=-80;
    object.raycast=()=>{};
  }

  surface.geometry.computeBoundingSphere();
  const bounds=surface.geometry.boundingSphere!;
  const haze=new Color(0xb9d7e7);
  const steelTint=new Color(.49,.58,.68), pierTint=new Color(.49,.54,.57);
  const anchor=new Vector3(Infinity,Infinity,Infinity);
  const cutoff=new Float32Array(rows.length), strength=new Float32Array(rows.length);
  let cursor=rows.length,ready=false;
  function sampleOcclusion(i:number) {
    const [x,,z]=rows[i];
    const dx=x-anchor.x,dz=z-anchor.z,distance=Math.hypot(dx,dz);
    // The streamed bridge owns the foreground. The far shape fades in
    // beyond it and disappears into the atmosphere by 40 km.
    strength[i]=fade(700,1500,distance)*(1-fade(17000,40000,distance));
    cutoff[i]=-Infinity;
    if(strength[i]===0)return;
    let slope=-Infinity;
    // Check terrain beyond the draw distance too. Foreground geometry
    // still occludes the compressed silhouette through the depth buffer.
    for(let at=100;at<distance-80;at+=100) {
      const t=at/distance;
      const terrain=coastHeight(anchor.x+dx*t,anchor.z+dz*t);
      slope=Math.max(slope,(terrain-anchor.y)/at);
    }
    cutoff[i]=anchor.y+slope*distance;
  }
  function updateOcclusion(eye:Vector3) {
    const travel=Math.hypot(eye.x-anchor.x,eye.z-anchor.z),climb=Math.abs(eye.y-anchor.y);
    if(travel>1200 || climb>100) {
      ready=false;
      cursor=rows.length;
    }
    if(cursor===rows.length && (travel>120 || climb>4)) {
      anchor.copy(eye);
      cursor=0;
    }
    if(cursor===rows.length)return;
    // Keep the previous complete mask visible while sampling the next
    // position, just as the two mountain bands update their elevations.
    const end=Math.min(rows.length,cursor+7);
    for(;cursor<end;cursor++)sampleOcclusion(cursor);
    if(cursor<rows.length)return;
    for(let i=0;i<pos.count;i++) {
      const row=rowIds[i];
      tint.setW(i,strength[row]*fade(-1,2,pos.getY(i)-cutoff[row]));
    }
    tint.needsUpdate=true;
    ready=true;
  }
  function update(eye:Vector3,fog:Scene["fog"],visibility:number) {
    const distance=eye.distanceTo(bounds.center);
    group.visible=visibility>0 && distance<40000+bounds.radius;
    if(!group.visible)return;
    // The parent follows the camera. Apply one uniform transform to the
    // entire real bridge so perspective angles and pier spacing stay true.
    const scale=Math.min(1,3100/(distance+bounds.radius));
    group.position.copy(eye).multiplyScalar(-scale);
    group.scale.setScalar(scale);
    if(fog)haze.copy(fog.color);
    surface.material.color.copy(haze).multiply(steelTint);
    outline.material.color.copy(haze).multiply(pierTint);
    surface.material.opacity=visibility*.80;
    outline.material.opacity=visibility*.66;
    updateOcclusion(eye);
    group.visible=ready;
  }
  function dispose() {
    group.removeFromParent();
    for(const part of [surface,outline]) {
      part.geometry.dispose();part.material.dispose();
    }
  }
  return {group,update,dispose};
}
