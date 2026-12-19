import {terrainPatch} from '../document/terrainGrid.ts';
import {colliderBox} from './excavation.ts';

// Prototype on the regional map. The garage and ramps are private surfaces.
// They do not move player saves, provide storage or create traffic lanes.
const prefix='south-bay-coast-launch-';
export function waterfrontLaunch(out,objects){
  const approach=objects.find(o=>o.id==='bin-barrio-approach-5');
  if(!approach)return;
  const surface=(id,name,rows,color='#958f81')=>
    out.push(terrainPatch(prefix+id,name,rows,color,'terrain-grid','firm'));
  // Start on the southern edge of the exact inclined Barrio Logan slab.
  const a=approach.yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  const deck=approach.parts[0], [x,y,z]=approach.position;
  function lip(u){
    const v=approach.size[2]/2-.04;
    return [x+c*u+s*v, y+approach.size[1]*(deck.position[1]+deck.size[1]/2+
      (deck.rise??0)*u/approach.size[0]),z-s*u+c*v];
  }
  const feeder=[
    [269.4,4.78,269],[271.5,4.24,277],[275.7,3.45,286],[278.5,2.65,296],
    [278.6,1.94,305],[276,1.46,313],[272.6,1.15,321],[271,1.02,329],
    [271.8,.92,337],[275,.82,346],[278,.74,355],[279,.64,366],[279,.64,385],[279,.64,405]
  ];
  const rows=feeder.map(([x,y,z],i)=>{
    const p=i?feeder[i-1]:lip(19),q=feeder[Math.min(i+1,feeder.length-1)];
    const dx=q[0]-p[0],dz=q[2]-p[2],l=Math.hypot(dx,dz);
    return [-4,4].map(d=>[x+d*dz/l,y,z-d*dx/l]);
  });
  const drive=[[lip(15),lip(23)],...rows];
  // A pair of battered sidewalls seats the elevated throat on the shore.
  const edge=(a,b)=>[a[0]+.03*(a[0]-b[0]),-.55,a[2]+.03*(a[2]-b[2])];
  surface('access','Barrio Logan · waterfront drive',
    drive.map(([a,b])=>[edge(a,b),a,b,edge(b,a)]),'#85857c');

  // Fold the apron gently into the ramp. At the toe the shallowest
  // point of the full width remains below both small-craft drafts.
  const section=(x,y,half)=>[[x,y,419+half],[x,y,419-half]];
  surface('slipway','Bay launch · reverse to water',[
    section(229,-1.60,3.5),section(245,.10,3.5),section(249,.48,3.5),
    section(251,.60,3.5),section(254,.64,4),section(265,.64,4)
  ],'#b0a899');
  const pad=(id,title,w,e,n,s,color)=>surface(id,title,
    [[[w,.64,n],[e,.64,n]],[[w,.64,s],[e,.64,s]]],color);
  pad('court','Waterfront · 28 m turning court',265,293,405,433,'#a8a397');
  pad('parking','Waterfront · garage floor',293,310,405,422,'#8b897f');
  pad('home','Waterfront · future home footprint',293,310,422,436,'#baa787');

  // Four side-by-side car stalls. Leave the western doors open. The
  // 17 m clear through bay aligns with the center of the slipway at z=419.
  const carport=colliderBox(prefix+'garage','garage',[301.5,.64,413.5],[17,4.5,17],'#bab5a5');
  carport.name='Waterfront · four car bays and a trailer bay';
  carport.parts=[];
  function box(x,y,z,w,h,d,color,solid=true){
    carport.parts.push({shape:'box',position:[(x-301.5)/17,y/4.5,(z-413.5)/17],
      size:[w/17,h/4.5,d/17],color,solid});
  }
  box(301.5,4.35,413.5,17,.30,17,'#5c7374');
  box(309.85,2.1,410.75,.3,4.2,11.5,'#d5cbb8');
  box(301.5,2.1,405.1,17,4.2,.20,'#d5cbb8');
  box(301.5,2.1,421.9,17,4.2,.20,'#d5cbb8');
  for(const zz of [408,410.83,413.66,416.50]){
    box(301.5,.009,zz,16.5,.018,.11,'#efe6c7',false);
  }
  for(const zz of [405.16,410.83,416.50,421.84]){
    for(const xx of [293.17,309.83])box(xx,2.1,zz,.24,4.2,.24,'#506367');
  }
  box(293.12,3.95,410.75,.24,.50,11.5,'#ad805b');
  for(const zz of [406.6,409.43,412.25,415.08]){
    box(300.25,.075,zz,.22,.15,1.75,'#cbb88e');
    box(293.10,3.9,zz,.26,.12,1.48,'#f2d39d',false);
  }
  out.push(carport);
}
