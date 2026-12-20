// Held navigation contact compiler. It consumes the same serialized terrain
// triangles that render/collide, not another road fit. XZ chord, lane width,
// station ordering and directed graph nodes are never modified.
import {terrainFaces} from './landSurvey.ts';

const cell=x=>Math.floor(x/32),lerp=(a,b,t)=>a+(b-a)*t;
const pointAt=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
const EPS=1e-10,BARYCENTRIC_EPS=1e-7,CLIP_EPS=1e-10;
// Serialized terrain positions are rounded at metre-scale transforms. A
// sub-50-micrometre gap is still recorded, never called a physical triangle.
export const QUANTIZED_SEAM_LIMIT=.00005;
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

// Triangles are separately indexed even when several decks share XZ.
// 'point' remains compatible with the source-knot receipt. 'trace' returns
// exact affine intervals of a horizontal chord on those physical triangles.
export function buildSweetwaterSurfaceIndex(objects){
 const cells=new Map();let serial=0;
 for(const object of objects){
   let triangle=0;
   for(const [[ax,ay,az],[bx,by,bz],[cx,cy,cz]] of terrainFaces([object])){
     const faceIndex=triangle++,det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az);if(Math.abs(det)<1e-9)continue;
     const weights=(x,z)=>{
       const v=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det,w=((bx-ax)*(z-az)-(bz-az)*(x-ax))/det;
       return [1-v-w,v,w];
     };
     const plane=(x,z)=>{const [u,v,w]=weights(x,z);return u*ay+v*by+w*cy;};
     const face={id:object.id,triangle:faceIndex,serial:serial++,plane,weights,height(x,z){
       const ws=weights(x,z);if(Math.min(...ws)>=-BARYCENTRIC_EPS)return ws[0]*ay+ws[1]*by+ws[2]*cy;
     }};
     for(let x=cell(Math.min(ax,bx,cx));x<=cell(Math.max(ax,bx,cx));x++)for(let z=cell(Math.min(az,bz,cz));z<=cell(Math.max(az,bz,cz));z++){
       const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(face);
     }
   }
 }
 const findPoint=([x,y,z],allowed)=>{
   let best=null;
   for(const f of cells.get(cell(x)+','+cell(z))??[]){
     if(allowed&&!allowed.has(f.id))continue;
     const h=f.height(x,z);if(h===undefined)continue;
     const error=Math.abs(h-y);
     if(!best||error<best.error-1e-10||(Math.abs(error-best.error)<=1e-10&&f.id<best.id))
       best={id:f.id,triangle:f.triangle,height:h,error};
   }
   return best;
 };
 // Clip against barycentric half-planes. This is a triangle/chord
 // intersection, not sampling at an arbitrary distance grid.
 function clippedFaces(a,b,allowed){
   const faces=new Set();
   for(let x=cell(Math.min(a[0],b[0]));x<=cell(Math.max(a[0],b[0]));x++)for(let z=cell(Math.min(a[2],b[2]));z<=cell(Math.max(a[2],b[2]));z++)
     for(const f of cells.get(x+','+z)??[])if(!allowed||allowed.has(f.id))faces.add(f);
   const hits=[];
   for(const face of faces){
     const u=face.weights(a[0],a[2]),v=face.weights(b[0],b[2]);let lo=0,hi=1;
     for(let k=0;k<3;k++){
       const d=v[k]-u[k];
       if(Math.abs(d)<1e-12){if(u[k]<-CLIP_EPS){lo=1;hi=0;break;}continue;}
       const t=(-CLIP_EPS-u[k])/d;
       if(d>0)lo=Math.max(lo,t);else hi=Math.min(hi,t);
     }
     if(hi-lo>EPS)hits.push({lo,hi,face});
   }
   return hits;
 }
 function trace(a,b,allowed,maxDeviation=.2){
   const hits=clippedFaces(a,b,allowed).filter(({lo,hi,face})=>{
     const p=pointAt(a,b,(lo+hi)/2);return Math.abs(face.plane(p[0],p[2])-p[1])<=maxDeviation;
   });
   const cuts=[0,1,...hits.flatMap(h=>[h.lo,h.hi])].sort((a,b)=>a-b)
     .filter((v,i,ar)=>!i||v-ar[i-1]>EPS);
   // The clipping tolerance can leave the last cut a few nm before 1.
   cuts[cuts.length-1]=1;
   const intervals=[];
   for(let i=1;i<cuts.length;i++){
     const lo=cuts[i-1],hi=cuts[i],mid=(lo+hi)/2,p=pointAt(a,b,mid);
     let best=null;
     for(const h of hits)if(h.lo<=mid+EPS&&h.hi>=mid-EPS){
       const error=Math.abs(h.face.plane(p[0],p[2])-p[1]);
       if(error<=maxDeviation&&(!best||error<best.error-1e-10||(Math.abs(error-best.error)<=1e-10&&h.face.serial<best.face.serial)))best={face:h.face,error};
     }
     const face=best?.face??null,prior=intervals.at(-1);
     if(prior&&prior.face===face)prior.hi=hi;else intervals.push({lo,hi,face});
   }
   return intervals;
 }
 // Terrain screening is deliberately separate from road-level contact. The
 // highest *eligible terrain* is needed here: picking the closest ground
 // could hide terrain bleed. Include upper-envelope face crossings between
 // clip endpoints so the returned segments are exact affine spans.
 function traceTop(a,b,allowed){
   const hits=clippedFaces(a,b,allowed).map(h=>{
     const y0=h.face.plane(a[0],a[2]),y1=h.face.plane(b[0],b[2]);return {...h,y0,slope:y1-y0};
   });
   const cuts=[0,1,...hits.flatMap(h=>[h.lo,h.hi])];
   for(let i=0;i<hits.length;i++)for(let j=i+1;j<hits.length;j++){
     const p=hits[i],q=hits[j],d=p.slope-q.slope;
     if(Math.abs(d)<1e-12)continue;
     const t=(q.y0-p.y0)/d;if(t>Math.max(p.lo,q.lo)+EPS&&t<Math.min(p.hi,q.hi)-EPS)cuts.push(t);
   }
   const sorted=cuts.sort((a,b)=>a-b).filter((v,i,ar)=>!i||v-ar[i-1]>EPS);sorted[sorted.length-1]=1;
   const out=[];
   for(let i=1;i<sorted.length;i++){
     const lo=sorted[i-1],hi=sorted[i],mid=(lo+hi)/2;let best=null,height=-Infinity;
     for(const h of hits)if(h.lo<=mid+EPS&&h.hi>=mid-EPS){
       const y=h.y0+h.slope*mid;if(y>height+1e-10||(Math.abs(y-height)<=1e-10&&h.face.serial<(best?.serial??Infinity))){best=h.face;height=y;}
     }
     const prior=out.at(-1);if(prior&&prior.face===best)prior.hi=hi;else out.push({lo,hi,face:best});
   }
   return out;
 }
 return Object.assign(q=>{const h=findPoint(q);return h?{id:h.id,error:h.error}:null;},{point:findPoint,trace,traceTop});
}

// Project a fixed horizontal guide onto its explicitly observed source-knot
// deck owners. Never follow a higher deck just because it shares XZ. New
// vertices lie ON the original XZ chords; their Y is read from the face.
// At a shared triangle seam allow an exact vertex with tiny roundoff only.
// A genuine hole or level discontinuity is reported and blocks the profile.
export function conformSweetwaterGuide(guide,knotReceipt,index,{ownerRoadIds=new Map(),maxDeviation=.2,seamTolerance=.01}={}){
 const observed=new Set(knotReceipt.observedOwners??knotReceipt.spans.map(s=>s.owner).filter(Boolean)),roadIds=new Set([...observed].map(o=>ownerRoadIds.get(o)).filter(Boolean)),
   allowed=new Set([...observed,...[...ownerRoadIds].filter(([,r])=>roadIds.has(r)).map(([id])=>id)]),points=[],segments=[],issues=[],numericalSeams=[],records=[];
 let maxCorrection=0,maxSeam=0,maxGrade=0,missingLength=0,sourceLength=0,maxResidual=0,maxEmittedGrade=0,maxShortGrade=0;
 const addPoint=(a,b,t,y,sourceSegment)=>{
   const p=pointAt(a.point,b.point,t),expectedY=p[1];maxCorrection=Math.max(maxCorrection,Math.abs(p[1]-y));p[1]=y;
   const n=pointAt(a.normal,b.normal,t),len=Math.hypot(...n);
   return {station:lerp(a.station,b.station,t),point:p,normal:n.map(v=>v/len),offset:lerp(a.offset,b.offset,t),sourceSegment,t,expectedY};
 };
 for(let i=0;i<guide.points.length-1;i++){
   const a=guide.points[i],b=guide.points[i+1],distance=gap(a.point,b.point);sourceLength+=distance;
   if(distance<1e-7){issues.push({kind:'zero-chord',sourceSegment:i});continue;}
   for(const {lo,hi,face} of index.trace(a.point,b.point,allowed,maxDeviation)){
     const a0=pointAt(a.point,b.point,lo),b0=pointAt(a.point,b.point,hi),length=distance*(hi-lo);
     const start=face?.plane(a0[0],a0[2]),end=face?.plane(b0[0],b0[2]);
     records.push({a,b,i,lo,hi,face,length,a0,b0,start,end});
   }
 }
 for(let k=0;k<records.length;k++){
   const r=records[k],{a,b,i,lo,hi,face,length,a0,b0}=r;
   let {start,end}=r;
   if(!face){
     missingLength+=length;
     // Do not silently turn a missing triangle into a pavement owner.
     // Quantization-only seams may get a *guide* connector; the receipt
     // preserves its hole length and null owner for later physical repair.
     if(length>QUANTIZED_SEAM_LIMIT){
       issues.push({kind:'missing-triangle',sourceSegment:i,lo,hi,length,point:a0});continue;
     }
     const before=records[k-1],after=records[k+1];
     start=before?.end??a0[1];end=after?.start??b0[1];
     if(Math.abs(start-end)>seamTolerance){
       issues.push({kind:'quantized-seam-level-discontinuity',sourceSegment:i,lo,hi,length,start,end});continue;
     }
     numericalSeams.push({sourceSegment:i,lo,hi,length,point:a0});
   }
   const from=addPoint(a,b,lo,start,i),to=addPoint(a,b,hi,end,i),grade=Math.abs(end-start)/length;
   if(face)maxGrade=Math.max(maxGrade,grade);
   let first=points.length-1;
   const prev=points.at(-1);
   if(prev&&gap(prev.point,from.point)<1e-7){
     const seam=Math.abs(prev.point[1]-from.point[1]);maxSeam=Math.max(maxSeam,seam);
     if(seam>seamTolerance)issues.push({kind:'deck-discontinuity',sourceSegment:i,t:lo,seam,prior:segments.at(-1)?.owner,owner:face?.id??null});
     prev.point[1]=(prev.point[1]+from.point[1])/2;
   }else{first=points.length;points.push(from);}
   segments.push({first,last:points.length,owner:face?.id??null,triangle:face?.triangle??null,sourceSegment:i,lo,hi,
     grade,height:[start,end],length,...(!face&&{kind:'quantized-seam'})});points.push(to);
 }
 // Keep original graph node poses exact. The raw source knot gate already
 // checks their level; the affine plane residual includes these pinned ends.
 if(points.length){
   for(const [out,raw] of [[points[0],guide.points[0]],[points.at(-1),guide.points.at(-1)]]){
     const error=Math.abs(out.point[1]-raw.point[1]);
     if(gap(out.point,raw.point)>1e-6||error>seamTolerance)issues.push({kind:'endpoint-contact',error,point:out.point,expected:raw.point});
     maxResidual=Math.max(maxResidual,error);out.point=raw.point.slice();out.station=raw.station;out.normal=raw.normal.slice();out.offset=raw.offset;
   }
 }
 // With affine face intervals the maximum vertical centreline error for a
 // linear segment is attained at either endpoint. No midpoint-only proof.
 for(const s of segments){
   const p=points[s.first],q=points[s.last],length=gap(p.point,q.point),grade=Math.abs(p.point[1]-q.point[1])/Math.max(length,1e-12);
   if(length>=.1)maxEmittedGrade=Math.max(maxEmittedGrade,grade);
   else maxShortGrade=Math.max(maxShortGrade,grade);
   if(s.owner)maxResidual=Math.max(maxResidual,Math.abs(p.point[1]-s.height[0]),Math.abs(q.point[1]-s.height[1]));
 }
 return {id:guide.id,from:guide.from,to:guide.to,kind:guide.kind??'travel',width:guide.width,allowedOwners:[...allowed],points,segments,
   receipt:{sourceKnots:guide.points.length,contactKnots:points.length,sourceLength,maxCorrection,maxSeam,maxResidual,maxGrade,maxEmittedGrade,maxShortGrade,missingLength,numericalSeams,issues}};
}


// Reduce vertical-only triangle breakpoints without moving a horizontal
// source chord or dropping a graph node. Every sub-face boundary is checked
// against the proposed linear nav segment, including both sides of a
// quantized seam. Never smooth over a surface residual above 10 mm.
export function simplifySweetwaterGuide(profile,{residualLimit=.01}={}){
 const {segments}=profile,nav=[],runs=[],issues=[];
 // Grade-constrained feasible height intervals. Each face gives an
 // independent +/- residualLimit bound at each end; their intersection
 // includes both sides of a physical seam. Pin actual directed endpoints.
 const points=profile.points.map(p=>({...p,point:p.point.slice()})),limits=points.map(p=>[p.point[1]-residualLimit,p.point[1]+residualLimit]),distances=points.map((p,i)=>i?gap(points[i-1].point,p.point):0);
 for(const s of segments)if(s.owner)for(const [i,y] of [[s.first,s.height[0]],[s.last,s.height[1]]]){
   limits[i]=[Math.max(limits[i][0],y-residualLimit),Math.min(limits[i][1],y+residualLimit)];
 }
 if(points.length){limits[0]=[points[0].point[1],points[0].point[1]];limits[limits.length-1]=[points.at(-1).point[1],points.at(-1).point[1]];}
 const feasible=grade=>{
   const out=[];
   for(let i=0;i<limits.length;i++){
     let [lo,hi]=limits[i];
     if(i){lo=Math.max(lo,out[i-1][0]-grade*distances[i]);hi=Math.min(hi,out[i-1][1]+grade*distances[i]);}
     if(lo>hi+1e-10)return null;
     out.push([lo,Math.max(lo,hi)]);
   }
   return out;
 };
 let gradeCap=.08,feasibleIntervals=feasible(gradeCap);
 if(!feasibleIntervals){
   let lo=.08,hi=.16;
   while(hi<10&&!feasible(hi))hi*=2;
   if(!feasible(hi))issues.push({kind:'no-continuous-grade-fit'});
   else{
     for(let i=0;i<36;i++){const mid=(lo+hi)/2;if(feasible(mid))hi=mid;else lo=mid;}
     gradeCap=hi+1e-8;feasibleIntervals=feasible(gradeCap);
   }
 }
 if(feasibleIntervals)for(let i=points.length-1;i>=0;i--){
   let [lo,hi]=feasibleIntervals[i];
   if(i+1<points.length){const next=points[i+1].point[1],dy=gradeCap*distances[i+1];lo=Math.max(lo,next-dy);hi=Math.min(hi,next+dy);}
   const preferred=points[i].expectedY??points[i].point[1];points[i].point[1]=Math.min(hi,Math.max(lo,preferred));
 }
 let maxResidual=0,maxGrade=0,overGrade=0,gradeLength=0;
 for(let k=0;k<segments.length;){
   const start=k,sourceSegment=segments[k].sourceSegment;
   while(k<segments.length&&segments[k].sourceSegment===sourceSegment)k++;
   for(let head=start;head<k;){
     let selected=null;
     for(let end=k-1;end>=head;end--){
       const first=segments[head].first,last=segments[end].last,a=points[first],b=points[last],
         length=gap(a.point,b.point);
       if(length<1e-8)continue;
       let residual=0,contiguous=true;
       for(let j=head;j<=end;j++){
         const s=segments[j];
         if(j>head&&segments[j-1].last!==s.first){contiguous=false;break;}
         if(!s.owner)continue;
         for(const [index,y] of [[s.first,s.height[0]],[s.last,s.height[1]]]){
           const f=gap(a.point,points[index].point)/length;
           residual=Math.max(residual,Math.abs(lerp(a.point[1],b.point[1],f)-y));
         }
       }
       if(contiguous&&residual<=residualLimit+1e-10){selected={first,last,length,residual,end};break;}
     }
     if(!selected){
       issues.push({kind:'cannot-simplify-contact',sourceSegment,interval:head});head++;continue;
     }
     const {first,last,length,residual,end}=selected,a=points[first],b=points[last],grade=Math.abs(b.point[1]-a.point[1])/length;
     let navFirst=nav.length-1;
     if(!nav.length||nav.at(-1)!==a){navFirst=nav.length;nav.push(a);}
     runs.push({first:navFirst,last:nav.length,sourceSegment,contactFirst:head,contactLast:end,length,grade,residual});nav.push(b);
     maxResidual=Math.max(maxResidual,residual);maxGrade=Math.max(maxGrade,grade);
     if(grade>.08+1e-8){overGrade++;gradeLength+=length;}
     head=end+1;
   }
 }
 return {points:nav,runs,receipt:{knots:nav.length,segments:runs.length,maxResidual,maxGrade,minimumRequiredGrade:gradeCap,overGrade,gradeLength,issues}};
}

// Independently examine the two lane-edge elevations. A slanted triangle
// can support a wheel at a different elevation than the centre guide;
// report that crossfall instead of pretending the deck is level. Horizontal
// offsets always use the unit normal and unchanged physical lane width.
export function screenSweetwaterGuideTracks(profile,index,{spacing=.5,maxDeviation=.2,navigation=simplifySweetwaterGuide(profile)}={}){
 const allowed=new Set(profile.allowedOwners),half=profile.width/2-.05;
 let samples=0,missing=0,nearSeam=0,offLevel=0,maxCrossfall=0,maxSideDelta=0,maxCenterResidual=0,maxWheelSpread=0,
   edgeChordLength=0,edgeGapLength=0,edgeNumericalSeams=0,edgeOpenGaps=0,maxEdgeGap=0,maxEdgeGrade=0,maxProbeWidthDeficit=0;
 const examples=[],edgeFailures=[];
 const offsetPoint=(p,normal,d)=>[p[0]+d*normal[0],p[1],p[2]+d*normal[1]];
 function nearby(q){
   for(const d of [QUANTIZED_SEAM_LIMIT/2,QUANTIZED_SEAM_LIMIT])for(let i=0;i<8;i++){
     const theta=i*Math.PI/4,h=index.point([q[0]+d*Math.cos(theta),q[1],q[2]+d*Math.sin(theta)],allowed);
     if(h&&h.error<=maxDeviation)return h;
   }
   return null;
 }
 for(const s of navigation.runs){
   const a=navigation.points[s.first],b=navigation.points[s.last],count=Math.max(1,Math.ceil(gap(a.point,b.point)/spacing));
   // A normalized cross-section always spans the full set of wheel probes.
   // Partition its rotating offset track until each linear chord departs
   // from the constant-width offset by at most 1 mm across both edges.
   const unit=n=>n.map(v=>v/Math.hypot(...n)),at=t=>({p:pointAt(a.point,b.point,t),n:unit(pointAt(a.normal,b.normal,t))});
   function edgeChords(lo,hi,u,v){
     const deficit=2*half*Math.max(0,1-Math.hypot(...pointAt(u.n,v.n,.5)));
     if(deficit>.001&&hi-lo>1e-8){
       const mid=(lo+hi)/2,m=at(mid);edgeChords(lo,mid,u,m);edgeChords(mid,hi,m,v);return;
     }
     maxProbeWidthDeficit=Math.max(maxProbeWidthDeficit,deficit);
     for(const d of [-half,half]){
       const left=offsetPoint(u.p,u.n,d),right=offsetPoint(v.p,v.n,d),length=gap(left,right);edgeChordLength+=length;
       for(const {lo:t0,hi:t1,face} of index.trace(left,right,allowed,maxDeviation)){
         const span=length*(t1-t0);
         if(face){
           const p=pointAt(left,right,t0),q=pointAt(left,right,t1);
           maxEdgeGrade=Math.max(maxEdgeGrade,Math.abs(face.plane(p[0],p[2])-face.plane(q[0],q[2]))/Math.max(span,1e-12));
         }else{
           edgeGapLength+=span;maxEdgeGap=Math.max(maxEdgeGap,span);
           if(span<=QUANTIZED_SEAM_LIMIT)edgeNumericalSeams++;else edgeOpenGaps++;
           if(edgeFailures.length<4&&span>QUANTIZED_SEAM_LIMIT)edgeFailures.push({sourceSegment:s.sourceSegment,side:Math.sign(d),lo:lerp(lo,hi,t0),hi:lerp(lo,hi,t1),length:span,point:pointAt(left,right,t0)});
         }
       }
     }
   }
   edgeChords(0,1,at(0),at(1));
   for(let j=0;j<=count;j++){
     const t=j/count,p=pointAt(a.point,b.point,t),n=pointAt(a.normal,b.normal,t),len=Math.hypot(...n);
     const probes=[-half,0,half].map(d=>offsetPoint(p,n.map(v=>v/len),d)),hits=probes.map(q=>index.point(q,allowed));
     samples+=3;
     for(let k=0;k<3;k++)if(!hits[k]||hits[k].error>maxDeviation){
       if(!hits[k]){missing++;if(nearby(probes[k]))nearSeam++;}
       else offLevel++;
       if(examples.length<4)examples.push({sourceSegment:s.sourceSegment,t,side:k-1,point:probes[k],hit:hits[k]});
     }
     if(hits[1])maxCenterResidual=Math.max(maxCenterResidual,hits[1].error);
     if(hits.every(Boolean)){
       const [l,c,r]=hits.map(h=>h.height);
       maxSideDelta=Math.max(maxSideDelta,Math.abs(l-c),Math.abs(r-c));
       maxWheelSpread=Math.max(maxWheelSpread,Math.abs(r-l));
       maxCrossfall=Math.max(maxCrossfall,Math.abs(r-l)/(2*half));
     }
   }
 }
 return {samples,missing,nearSeam,offLevel,maxCrossfall,maxSideDelta,maxCenterResidual,maxWheelSpread,
   edgeChordLength,edgeGapLength,edgeNumericalSeams,edgeOpenGaps,maxEdgeGap,maxEdgeGrade,maxProbeWidthDeficit,examples,edgeFailures};
}
