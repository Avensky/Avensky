import {terrainPatch} from "../document/terrainGrid.ts";
import {landSurvey} from "./landSurvey.ts";
import {colliderBox} from "./excavation.ts";

const key = "south-bay-coast-";
// The projected route bends with the SR-54 valley. Widths and depths are fictional.
export const sweetwaterChannel = [
  [215,947],[266,947],[340,936],[412,913],[516,844],[638,745],
  [790,643],[950,551],[1120,490],[1300,467],[1500,480],[1660,449],
];
const mix = (a,b,t) => a+(b-a)*t;
function riverZ(x) {
  for (let i=1;i<sweetwaterChannel.length;i++) {
    const [x0,z0]=sweetwaterChannel[i-1], [x1,z1]=sweetwaterChannel[i];
    if (x<=x1) return mix(z0,z1,Math.max(0,(x-x0)/(x1-x0)));
  }
  return sweetwaterChannel.at(-1)[1];
}
function distance(x,z,[ax,az],[bx,bz]) {
  const dx=bx-ax,dz=bz-az;
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
  return Math.hypot(x-ax-dx*t,z-az-dz*t);
}
// Rectangles pin dry quay lips and submerged basins. Their physical bed is
// independent of the non-solid water rectangles used by cameras and vessels.
const basins = [
  {x0:175,x1:248,z0:837,z1:906,depth:-4.9,fade:4},
  {x0:87,x1:145,z0:649,z1:709,depth:-4.9,fade:3},
  {x0:370,x1:566,z0:1518,z1:1782,depth:-2.4,fade:9},
];
const fairways = [
  // Keep the surveyed Coronado bridge landing dry while opening the north
  // and west passages around the compressed North Island headland.
  {a:[-744,331],b:[-737,241],radius:37,depth:-3.5,step:34},
  {a:[-737,241],b:[-525,82],radius:35,depth:-3.5,step:34},
  {a:[-525,82],b:[-367,49],radius:25,depth:-3.5,step:34},
  {a:[-367,49],b:[-118,194],radius:31,depth:-3.5,step:34},
  {a:[-118,194],b:[111,238],radius:37,depth:-3.6,step:34},
  {a:[111,238],b:[189,410],radius:53,depth:-3.6,step:34},
  {a:[116,355],b:[152,632],radius:38,depth:-3.6,step:34},
  {a:[152,632],b:[176,686],radius:28,depth:-3.6,step:34},
  {a:[192,880], b:[215,945], radius:13, depth:-4.9},
  {a:[140,680], b:[201,694], radius:13, depth:-4.9},
  {a:[176,686], b:[214,820], radius:43, depth:-4.2},
  {a:[190,811], b:[224,943], radius:14, depth:-4.9},
];
const overlap = (a,b) => a.x0<=b.x1&&a.x1>=b.x0&&a.z0<=b.z1&&a.z1>=b.z0;
const rect = (x0,x1,z0,z1)=>({x0,x1,z0,z1});
const channelBounds=sweetwaterChannel.slice(1).map(([x,z],i)=>{
  const [a,b]=sweetwaterChannel[i];return rect(a-40,x+40,Math.min(z,b)-45,Math.max(z,b)+45);
});
function fairwayBox(f) {
  const r=f.radius+10;
  return rect(Math.min(f.a[0],f.b[0])-r,Math.max(f.a[0],f.b[0])+r,Math.min(f.a[1],f.b[1])-r,Math.max(f.a[1],f.b[1])+r);
}
function lower(base,gap,depth,fade) {
  return Math.min(base,mix(depth,base,Math.max(0,Math.min(1,gap/fade))));
}
// Retain every surveyed tile ID and its physical native footprint. Add columns
// at channel bends, orient the extra interior rows along the two banks, and
// interpolate the original land triangles wherever no water cut is needed.
function dredge(tile) {
  if (!tile.id.startsWith("binational-land-") || !tile.terrain || tile.yaw) return;
  const g=tile.terrain, p=g.points.map(q=>q.map((v,i)=>v*tile.size[i]+tile.position[i]));
  const x0=p[0][0],x1=p[g.columns-1][0],z0=p[0][2],z1=p.at(-1)[2],limits=rect(x0,x1,z0,z1);
  const boxes=basins.filter(b=>overlap(limits,rect(b.x0-b.fade,b.x1+b.fade,b.z0-b.fade,b.z1+b.fade)));
  const runs=fairways.filter(f=>overlap(limits,fairwayBox(f)));
  const channel=channelBounds.some(b=>overlap(limits,b));
  if (!channel&&!boxes.length&&!runs.length) return;
  const xs=p.slice(0,g.columns).map(t=>t[0]),zs=p.filter((_,i)=>i%g.columns===0).map(t=>t[2]);
  const add=(list,min,max,n)=>{if(n>min+.16&&n<max-.16&&!list.some(v=>Math.abs(v-n)<.16))list.push(n);};
  const X=n=>add(xs,x0,x1,n),Z=n=>add(zs,z0,z1,n);
  if(channel) {
    for(const [x] of sweetwaterChannel)X(x);
    for(const x of [175,185,1680,1695]) X(x);
  }
  for(const b of boxes){
    for(const x of [b.x0-b.fade,b.x0,b.x1,b.x1+b.fade])X(x);
    for(const z of [b.z0-b.fade,b.z0,b.z1,b.z1+b.fade])Z(z);
  }
  for(const f of runs){
    const b=fairwayBox(f);
    const step=f.step??22;
    for(let x=Math.ceil(b.x0/step)*step;x<b.x1;x+=step)X(x);
    for(let z=Math.ceil(b.z0/step)*step;z<b.z1;z+=step)Z(z);
  }
  xs.sort((a,b)=>a-b);zs.sort((a,b)=>a-b);
  const sample=landSurvey([tile]);
  let changed=false;
  const cols=xs.map(x=>{
    const knots=[...zs];
    if(channel){
      const center=riverZ(x);
      // These are z offsets, so allow for the local plan angle of the river.
      const slope=(riverZ(x+.1)-riverZ(x-.1))/.2, spread=Math.sqrt(1+slope*slope);
      for(const d of [-43,-30,-19,19,30,43])knots.push(Math.min(z1-.1,Math.max(z0+.1,center+d*spread)));
    }
    knots.sort((a,b)=>a-b);
    // A row outside this tile rests just inside its boundary. Keep triangles
    // nondegenerate when the moving river crosses a fixed survey row.
    for(let j=1;j<knots.length-1;j++)knots[j]=Math.max(knots[j],knots[j-1]+.06);
    for(let j=knots.length-2;j>0;j--)knots[j]=Math.min(knots[j],knots[j+1]-.06);
    return knots.map(z=>{
      const base=sample(x,z);
      if(base===undefined)throw Error("Missing coastal terrain sample on "+tile.id);
      let height=base;
      for(const b of boxes)height=lower(height,Math.max(b.x0-x,x-b.x1,b.z0-z,z-b.z1),b.depth,b.fade);
      for(const f of runs)height=lower(height,distance(x,z,f.a,f.b)-f.radius-2,f.depth,8);
      if(channel) {
        const d=Math.min(...sweetwaterChannel.slice(1).map((v,i)=>distance(x,z,sweetwaterChannel[i],v)));
        height=lower(height,d-20,-5.2,18);
      }
      if(height<base-.00001)changed=true;
      return [x,height,z];
    });
  });
  if(!changed)return;
  const rows=cols[0].map((_,i)=>cols.map(c=>c[i]));
  return terrainPatch(tile.id,tile.name,rows,tile.color,"terrain-grid",g.surface);
}

function strips(out,id,name,rows,color,surface) {
  let first=0;
  while(first<rows.length-1) {
    let end=first+1;
    for(;end<rows.length;end++) {
      const pts=rows.slice(first,end+1).flat();
      if([0,2].some(k=>Math.max(...pts.map(p=>p[k]))-Math.min(...pts.map(p=>p[k]))>495))break;
    }
    end=Math.max(first+1,end-1);
    out.push(terrainPatch(key+id+"-"+first,name,rows.slice(first,end+1),color,"terrain-grid",surface));
    first=end;
  }
}
// A sequence of east-west profiles describes the broad north end and beach
// neck. The last profiles overlap the first Strand road cross sections.
const crown=[
  [75,-405,-364],[101,-488,-319],[150,-565,-242],[211,-644,-166],
  [261,-701,-110],[298,-706,-78],[327,-663,-80],[350,-583,-115],
  [376,-482,-117],[406,-401,-135],[436,-329,-148],[465,-262,-155],
  [490,-220,-148],[515,-174,-130],
];
function landforms(objects,out) {
  const crownRows=crown.map(([z,w,e])=>{
    const inland=mix(1.55,.93,Math.min(1,Math.max(0,(z-416)/45)));
    return [[w-8,-2.8,z],[w,.2,z],[w+12,Math.min(1.15,inland),z],[(w+e)/2,inland,z],[e-7,Math.min(1,inland),z],[e,.18,z],[e+8,-2.8,z]];
  });
  strips(out,"coronado-west","Coronado headland",crownRows.map(row=>row.slice(0,4)),"#989369","grass");
  strips(out,"coronado-east","Coronado village shore",crownRows.map(row=>row.slice(3)),"#989369","grass");
  const roads=objects.filter(o=>/^bay-strand-\d+$/.test(o.id)).sort((a,b)=>a.id.localeCompare(b.id));
  for(const [k,o] of roads.entries()){
    const rows=[];
    for(let i=0;i<o.terrain.points.length;i+=2){
      const a=o.terrain.points[i],b=o.terrain.points[i+1];
      const x=o.position[0]+(a[0]+b[0])*.5*o.size[0],z=o.position[2]+(a[2]+b[2])*.5*o.size[2],width=Math.hypot((b[0]-a[0])*o.size[0],(b[2]-a[2])*o.size[2]);
      let dx=(b[0]-a[0])*o.size[0]/width,dz=(b[2]-a[2])*o.size[2]/width;
      if(dx<0){dx=-dx;dz=-dz;}
      const beach=(z<560?35:22)+5*Math.cos(z*.014),bay=17+4*Math.sin(z*.009);
      rows.push([[-beach-10,-2.8],[-beach,.12],[-9,1.00],[9,1.00],[bay,.22],[bay+7,-2.8]].map(([d,y])=>[x+dx*d,y,z+dz*d]));
    }
    strips(out,"strand-"+k,"Silver Strand beach and dunes",rows,"#c2b992","sand");
  }
  // Marsh margins narrow toward the inland navigation limit and dip back
  // to the water at each end. Do not build a bank across the river mouth.
  for(const [suffix,sign] of [["n",-1],["s",1]]){
    const rows=sweetwaterChannel.map(([x,z],i)=>{
      const prev=sweetwaterChannel[Math.max(0,i-1)],next=sweetwaterChannel[Math.min(sweetwaterChannel.length-1,i+1)],len=Math.hypot(next[0]-prev[0],next[1]-prev[1]);
      const nx=-(next[1]-prev[1])/len,nz=(next[0]-prev[0])/len;
      return [[18,-5.25],[28,-.45],[31,.22],[38,.70],[44,-1.0]].map(([d,h])=>[x+sign*d*nx,i===0?Math.min(h,-.4):h,z+sign*d*nz]);
    });
    strips(out,"river-bank-"+suffix,"Sweetwater tidal bank",rows,"#858467","grass");
  }
  // The southern marsh rises only a few decimetres. Tidal creeks remain open
  // between the shore and the freeway rather than forming a continuous seawall.
  const marsh=[[1000,234,442],[1025,220,480],[1080,258,520],[1160,297,550],
    [1240,310,565],[1320,340,590],[1390,378,610],[1450,387,600],[1518,416,578]];
  strips(out,"marsh","Sweetwater tidal marsh",marsh.map(([z,w,e],i)=>
    [[w-5,-1.4],[w,.14],[mix(w,e,.19),.32],[mix(w,e,.28),i%3===0?-.65:-.22],
      [mix(w,e,.40),.31],[mix(w,e,.59),.33],[mix(w,e,.70),-.38],[mix(w,e,.83),.30],[e,-.4]]
    .map(([x,y])=>[x,y,z])),"#778263","grass");
  const bank=(name,x0,x1,z0,z1)=>strips(out,"quay-"+name,"Marina shore",[[[x0,.80,z0],[x1,.80,z0]],[[x0,.80,z1],[x1,.80,z1]]],"#bcae89","sand");
  bank("national",249,316,841,904);bank("strand",79,85,652,709);
}
const saltLines={
  outer:[[530,1822.8],[530,1774],[554,1700],[548,1631],[519,1545],[452,1535],[400,1573],[390,1654],[410,1723],[455,1763],[530,1774]],
  north:[[400,1573],[455,1604],[548,1631]],
  middle:[[390,1654],[468,1665],[548,1631]],
  south:[[410,1723],[473,1705],[554,1700]],
  cross:[[455,1604],[468,1665],[473,1705],[455,1763]]
};
function saltRoads(out){
  for(const [name,line] of Object.entries(saltLines)){
    const rows=line.map(([x,z],i)=>{
      const a=line[Math.max(0,i-1)], b=line[Math.min(line.length-1,i+1)], len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const nx=(b[1]-a[1])/len,nz=-(b[0]-a[0])/len;
      const y=z>1775?mix(1.05,2.25,(z-1775)/(1822.8-1775)):1.05;
      return [[-7,-2.45],[-3.2,y],[3.2,y],[7,-2.45]].map(([d,h])=>[x+nx*d,h,z+nz*d]);
    });
    strips(out,"salt-"+name,"Salt works service causeway",rows,"#a89b82","dirt");
  }
}

// Mutates the normal standalone world's object list before finalization.
// Source meshes remain untouched. The project builder may apply this twice.
export function applySouthBayCoast(layout) {
  if(layout.objects.some(o=>o.id.startsWith(key)))return layout;
  const added=[],wet=layout.objects.filter(o=>o.piece==="coastal-water-visual");
  layout.objects=layout.objects.map(tile=>{
    const rebuilt=dredge(tile);
    if(!rebuilt)return tile;
    const [x,,z]=tile.position,[w,,d]=tile.size;
    if(!wet.some(o=>Math.abs(o.position[0]-x)<=o.size[0]/2 && Math.abs(o.position[2]-z)<=o.size[2]/2)) {
      const water=colliderBox(key+"water-"+tile.id.slice(16),"coastal-water-visual",[x,-.12,z],[w,.12,d],"#286779",0,false);
      water.name="Sweetwater estuary";
      added.push(water);
    }
    return rebuilt;
  });
  landforms(layout.objects,added);saltRoads(added);
  layout.objects.push(...added);
  return layout;
}
