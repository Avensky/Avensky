// Private review adapter for #657 coastal-plan format. This never mutates the
// installed layout, adds collider shapes, widens a wetland, or grants access.
import {terrainIndices,validateTerrain} from '../document/terrainGrid.ts';

const eps=1e-7;
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const on=(p,a,b)=>Math.abs(cross(a,b,p))<=eps&&[0,1].every(i=>p[i]>=Math.min(a[i],b[i])-eps&&p[i]<=Math.max(a[i],b[i])+eps);
const edges=p=>p.map((a,i)=>[a,p[(i+1)%p.length]]);
function intersects(a,b,c,d){
  return on(a,c,d)||on(b,c,d)||on(c,a,b)||on(d,a,b)||
    (cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0);
}
function inside(p,ring){
  if(edges(ring).some(([a,b])=>on(p,a,b)))return false;
  return edges(ring).filter(([a,b])=>(a[1]>p[1])!==(b[1]>p[1])&&p[0]<a[0]+(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])).length%2===1;
}
function whollyInWetland(tri,rings){
  const [outer,...holes]=rings;
  if(!tri.every(p=>inside(p,outer)&&holes.every(h=>!inside(p,h))))return false;
  const boundaries=rings.flatMap(r=>edges(r));
  if(edges(tri).some(([a,b])=>boundaries.some(([c,d])=>intersects(a,b,c,d))))return false;
  return !holes.some(h=>h.some(p=>inside(p,tri)));
}
function clipZ(poly,z,keepGreater){
  const out=[];
  const side=p=>keepGreater?p[1]-z:z-p[1];
  for(const [a,b] of edges(poly)){
    const u=side(a),v=side(b);
    if(u>=0)out.push(a);
    if((u>0&&v<0)||(u<0&&v>0)){
      const t=u/(u-v);
      out.push([a[0]+(b[0]-a[0])*t,z]);
    }
  }
  return out;
}
function landOnly(tri,plan){
  const z0=Math.min(...tri.map(p=>p[1])),z1=Math.max(...tri.map(p=>p[1]));
  if(z1-z0<=eps||!tri.every(([x,z])=>x>plan.domain[0]&&x<plan.domain[2]&&z>plan.domain[1]&&z<plan.domain[3]))return false;
  // Horizontal boundaries in the source have no slope in the band sweep:
  // an edge contact must still be held rather than labelled dry.
  if((plan.horizontalEdges??[]).some(([x0,x1,z])=>{
    const a=[x0,z],b=[x1,z];
    return z>=z0&&z<=z1&&(inside(a,tri)||inside(b,tri)||edges(tri).some(([c,d])=>intersects(a,b,c,d)));
  }))return false;
  let covered=z0;
  for(const b of plan.bands){
    if(b.z1<=z0||b.z0>=z1)continue;
    if(b.z0>covered+eps||b.z1<=b.z0)return false;
    // The linear boundary inequalities attain their extrema at the
    // clipped triangle vertices, not merely the original corners.
    const piece=clipZ(clipZ(tri,b.z0,true),b.z1,false);
    if(piece.length&&!b.spans.some(([a,c,d,e,kind])=>kind==='land'&&piece.every(([x,z])=>{
      const t=(z-b.z0)/(b.z1-b.z0),lo=a+(d-a)*t,hi=c+(e-c)*t;
      return x>=lo+.05&&x<=hi-.05;
    })))return false;
    covered=Math.max(covered,b.z1);
  }
  return covered>=z1-eps;
}
function world(o,p){
  const angle=o.yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  return [o.position[0]+c*p[0]*o.size[0]+s*p[2]*o.size[2],o.position[1]+p[1]*o.size[1],
    o.position[2]-s*p[0]*o.size[0]+c*p[2]*o.size[2]];
}
const bounds=pts=>[Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[2])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[2]))];
function envelope(o){
  if(o.terrain)return bounds(o.terrain.points.map(p=>world(o,p)));
  return bounds([[-.5,0,-.5],[.5,0,-.5],[.5,0,.5],[-.5,0,.5]].map(p=>world(o,p)));
}
const overlap=(a,b,m=0)=>a[0]<=b[2]+m&&b[0]<=a[2]+m&&a[1]<=b[3]+m&&b[1]<=a[3]+m;
const digest=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);

export function reviewMarshMudding(objects,plan,review){
  if(plan.kind!=='coastal-plan-source'||plan.activation!=='inactive'||plan.version!==1||
      plan.metrics?.unresolvedBands!==0||
      !['frame','coast','bays','wetlands'].every(key=>digest(plan.sourceSha256?.[key])&&
      review.sourceSha256?.[key]===plan.sourceSha256[key]))throw Error('Coastal source identity/coverage not verified');
  if(!digest(review.elevationHash)||!Number.isFinite(review.highTideY)||!Number.isFinite(review.dryMargin)||
      review.dryMargin<.15)throw Error('Measured compatible elevation, high tide and dry margin required');
  if(!Array.isArray(review.ids)||!review.ids.length||new Set(review.ids).size!==review.ids.length)throw Error('Explicit unique candidate grid IDs required');
  const wet=plan.wetlands.find(w=>w.sourceId===review.wetlandId&&w.polygonIndex===review.polygonIndex);
  if(!wet||wet.class!=='Estuarine and Marine Wetland'||!/^E2US/.test(wet.code)||!wet.noBuildingPlacement||
      !wet.rings?.length)throw Error('Review requires the selected estuarine unconsolidated shore polygon, not deepwater or vegetated marsh');
  // Salt channels, road/rail, buildings and other overlapping natural grids
  // remain blocked. AABB overlap is deliberately conservative for this pilot.
  const selected=new Set(review.ids);
  const eligible=o=>o?.solid&&o.piece==='terrain-grid'&&['grass','dirt','sand','mud'].includes(o.terrain?.surface)&&
    !o.terrain.traffic&&!o.locked;
  if(objects.length!==new Set(objects.map(o=>o.id)).size)throw Error('Duplicate layout identities');
  const blocked=objects.filter(o=>o.solid&&(!selected.has(o.id)||!eligible(o))).map(o=>({id:o.id,box:envelope(o)}));
  const candidates=[],holds=[];
  for(const id of review.ids){
    const o=objects.find(q=>q.id===id);
    const reasons=[];
    if(!eligible(o)){
      holds.push({id,reasons:['missing, locked or not loose solid terrain']});continue;
    }
    const shapeCount=validateTerrain(o.terrain);
    const pts=o.terrain.points.map(p=>world(o,p));
    if(pts.some(p=>p[1]<review.highTideY+review.dryMargin))reasons.push('below dry tide margin');
    const inds=terrainIndices(o.terrain);
    for(let i=0;i<inds.length;i+=3){
      const tri=inds.slice(i,i+3).map(k=>[pts[k][0],pts[k][2]]);
      if(Math.abs(cross(...tri))<=eps||!landOnly(tri,plan)||!whollyInWetland(tri,wet.rings)){
        reasons.push('shoreline, creek, wetland hole or boundary');break;
      }
    }
    const box=bounds(pts);
    const conflicts=blocked.filter(q=>overlap(box,q.box,.5)).map(q=>q.id);
    // Selected patches may share a boundary, but not a positive-area
    // overlapping support surface that could win the native tire ray.
    for(const q of objects.filter(q=>q.id!==id&&selected.has(q.id)&&eligible(q))){
      const b=envelope(q);
      if(Math.min(box[2],b[2])-Math.max(box[0],b[0])>eps&&
          Math.min(box[3],b[3])-Math.max(box[1],b[1])>eps)conflicts.push(q.id);
    }
    if(conflicts.length)reasons.push('overlap/clearance hold: '+conflicts.join(', '));
    if(reasons.length)holds.push({id,reasons});
    else candidates.push({id,shapeCount,object:{...o,color:'#77604c',terrain:{...o.terrain,surface:'mud'}}});
  }
  return {activation:'inactive',candidates,holds,
    remainingGates:['prove native route entry and recovery/exit','test real wheel support/ruts and shared multiplayer','confirm visual/device cost']};
}

// Horizontal suitability only, with exact polygon/shoreline coverage checks.
// No object or height is generated by this plan-only site search.
export function scanMarshPlan(plan,domain,step=5){
  if(!Number.isFinite(step)||step<=0||step>20||
      domain.length!==4||!domain.every(Number.isFinite)||domain[0]>=domain[2]||domain[1]>=domain[3])
    throw Error('Invalid plan-only search area');
  const width=Math.floor((domain[2]-domain[0])/step),height=Math.floor((domain[3]-domain[1])/step);
  if(width*height>50000)throw Error('Plan-only search budget exceeded');
  const polygons=plan.wetlands.filter(w=>w.class==='Estuarine and Marine Wetland'&&/^E2US/.test(w.code)&&
      w.noBuildingPlacement&&overlap(w.bounds,domain));
  const accepted=new Map();
  let ambiguous=0;
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const x=domain[0]+i*step,z=domain[1]+j*step,b=[x,z,x+step,z+step];
    const a=[x,z],c=[x,z+step],d=[x+step,z],e=[x+step,z+step],tris=[[a,c,d],[d,c,e]];
    const found=polygons.filter(w=>w.bounds[0]<b[0]&&w.bounds[1]<b[1]&&w.bounds[2]>b[2]&&w.bounds[3]>b[3]&&
        tris.every(t=>whollyInWetland(t,w.rings)));
    if(!found.length||!tris.every(t=>landOnly(t,plan)))continue;
    if(found.length!==1){ambiguous++;continue;}
    accepted.set(i+','+j,found[0].sourceId+':'+found[0].polygonIndex);
  }
  const seen=new Set(),components=[];
  for(const [key,source] of accepted){
    if(seen.has(key))continue;
    const queue=[key];seen.add(key);
    for(let n=0;n<queue.length;n++){
      const [i,j]=queue[n].split(',').map(Number);
      for(const [a,b] of [[i-1,j],[i+1,j],[i,j-1],[i,j+1]]){
        const k=a+','+b;if(accepted.get(k)!==source||seen.has(k))continue;
        queue.push(k);seen.add(k);
      }
    }
    components.push({cells:queue.length,source,firstCell:queue[0]});
  }
  components.sort((a,b)=>b.cells-a.cells);
  const top=components[0];
  const anchor=top?.firstCell.split(',').map(Number);
  return {activation:'inactive',width,height,step,eligibleSourcePolygons:polygons.length,
    acceptedCells:accepted.size,ambiguousCells:ambiguous,components:components.length,
    largestComponentCells:top?.cells??0,largestComponent:top&&{source:top.source,
      firstCell:[domain[0]+anchor[0]*step,domain[1]+anchor[1]*step]},verticalStatus:'unresolved: no drivable surface verified'};
}
