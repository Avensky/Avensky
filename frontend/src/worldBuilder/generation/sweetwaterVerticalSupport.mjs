// Analytical review of serialized physical world geometry, not structural
// certification or an installed-world change. Never use a wheel/pavement hit
// as evidence that the deck has a ground or foundation load path.
import {buildSweetwaterSurfaceIndex} from './sweetwaterGuideSurface.mjs';
import {landSurvey} from './landSurvey.ts';
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const EPS=1e-9;
export const verticalScreen=Object.freeze({maxGrade:.08,maxStep:.01,maxRate:.003,bleed:.02,groundGap:.25,soffit:.75});
const cuts=values=>values.sort((a,b)=>a-b).filter((v,i,arr)=>!i||v-arr[i-1]>EPS);
const classifyOwner=id=>/^south-bay-(?:grade-|sweetwater-north-bank$|bank-street-)/.test(id)?'engineered':'land';

// Only actual solid ground/earthwork terrain. A rail bed, water surface,
// bridge, another traffic deck or path is not accepted as road foundation.
// Regional land is the serialized post-cut heightfield; its original grade
// is unknown, so at-grade vs cut cannot be inferred from it alone.
export function sweetwaterGroundOwners(layout){
 return layout.objects.filter(o=>o.solid&&o.piece==='terrain-grid'&&o.terrain&&!o.terrain.traffic&&(
   /^binational-land-/.test(o.id)||/^south-bay-(?:grade-|sweetwater-north-bank$|bank-street-|river-infield$|coast-(?:river-bank-|marsh-|paradise-marsh-|inlet-|estuary-))/.test(o.id)));
}

export function physicalRibbonRows(object){
 const {terrain,position,size,yaw=0}=object;
 if(terrain?.columns!==2||terrain.points.length<4||terrain.points.length%2)throw Error('Expected two-column physical pavement '+object.id);
 const c=Math.cos(yaw*Math.PI/180),s=Math.sin(yaw*Math.PI/180),world=([x,y,z])=>[
   position[0]+c*x*size[0]+s*z*size[2],position[1]+y*size[1],position[2]-s*x*size[0]+c*z*size[2]];
 let station=0;const rows=[];
 for(let i=0;i<terrain.points.length;i+=2){
   const left=world(terrain.points[i]),right=world(terrain.points[i+1]),center=mix(left,right,.5);
   if(rows.length)station+=gap(rows.at(-1).center,center);
   if(gap(left,right)<=EPS)throw Error('Collapsed physical road cross-section '+object.id);
   rows.push({row:i/2,station,left,center,right,width:gap(left,right)});
 }
 return rows;
}

export function longitudinalProfile(rows,screen=verticalScreen){
 const tracks={};
 for(const track of ['left','center','right']){
   let station=0;const segments=[],changes=[];
   for(let i=1;i<rows.length;i++){
     const a=rows[i-1][track],b=rows[i][track],length=gap(a,b);
     if(length<=EPS){segments.push({from:i-1,to:i,length,station,grade:null});continue;}
     const grade=(b[1]-a[1])/length;
     segments.push({from:i-1,to:i,length,station,grade});station+=length;
   }
   for(let i=1;i<segments.length;i++){
     const a=segments[i-1],b=segments[i];if(a.grade===null||b.grade===null)continue;
     const delta=b.grade-a.grade,rate=delta/((a.length+b.length)/2);
     changes.push({row:b.from,station:b.station,before:a.grade,after:b.grade,delta,rate,
       curve:delta>0?'sag':delta<0?'crest':'flat',flag:Math.abs(delta)>screen.maxStep||Math.abs(rate)>screen.maxRate});
   }
   const gs=segments.map(s=>s.grade).filter(Number.isFinite);
   tracks[track]={length:station,segments,changes,minGrade:Math.min(...gs),maxGrade:Math.max(...gs),
     maxAbsGrade:Math.max(0,...gs.map(Math.abs)),maxStep:Math.max(0,...changes.map(x=>Math.abs(x.delta))),
     maxRate:Math.max(0,...changes.map(x=>Math.abs(x.rate))),flagged:changes.filter(x=>x.flag).length};
 }
 return tracks;
}

const pointOn=(a,b,t)=>mix(a,b,t);
const rowPoint=(r,t)=>mix(r.left,r.right,t);
const project=(p,row)=>{
 const a=row.left,b=row.right,dx=b[0]-a[0],dz=b[2]-a[2];
 return ((p[0]-a[0])*dx+(p[2]-a[2])*dz)/(dx*dx+dz*dz);
};
// Measure all three tracks of the shared cross-section. On a widening or
// lane-group fork/merge, compare the actual overlap rather than pretending
// the full narrower and wider pavement widths are equal.
export function longitudinalJoint(a,b,screen=verticalScreen){
 const aa=a.at(-1),bb=b[0],a0=a.at(-2),b1=b[1],
   lp=project(bb.left,aa),rp=project(bb.right,aa),lo=Math.max(0,Math.min(lp,rp)),hi=Math.min(1,Math.max(lp,rp));
 if(hi-lo<=EPS)return {shared:false,reason:'No common cross-section projection'};
 const tracks=[lo,(lo+hi)/2,hi].map((t,i)=>{
   const p=rowPoint(aa,t),u=project(p,bb),q=rowPoint(bb,u),
     prior=rowPoint(a0,t),next=rowPoint(b1,u),dx=gap(prior,p),dz=gap(q,next),
     before=dx>EPS?(p[1]-prior[1])/dx:null,after=dz>EPS?(next[1]-q[1])/dz:null,
     delta=before===null||after===null?null:after-before;
   const signedAlong=dx>EPS?((q[0]-p[0])*(p[0]-prior[0])+(q[2]-p[2])*(p[2]-prior[2]))/dx:null;
   return {track:['left','center','right'][i],aFraction:t,bFraction:u,fromPoint:p,toPoint:q,horizontalGap:gap(p,q),signedAlong,verticalGap:q[1]-p[1],before,after,delta,
     flag:gap(p,q)>.01||Math.abs(q[1]-p[1])>.01||delta===null||Math.abs(delta)>screen.maxStep};
 });
 return {shared:true,overlapWidth:(hi-lo)*aa.width,tracks,flagged:tracks.some(t=>t.flag)};
}
// Resolve cap overlaps/gaps against the exact adjacent pavement triangles.
// A gap between named endpoint rows is not automatically a physical hole.
export function auditRoadJoint(a,b,screen=verticalScreen){
 const receipt=longitudinalJoint(physicalRibbonRows(a),physicalRibbonRows(b),screen);
 if(!receipt.shared)return {...receipt,flagged:true};
 const index=buildSweetwaterSurfaceIndex([a,b]),left=new Set([a.id]),right=new Set([b.id]);
 const tracks=receipt.tracks.map(t=>{
   const p=t.fromPoint,q=t.toPoint,length=gap(p,q);
   let uncovered=0,overlap=0,maxLevelDifference=0,missingEndpoint=false;
   if(length<=EPS){
     const h=index.point(p,left),k=index.point(p,right);missingEndpoint=!h||!k;
     if(h&&k)maxLevelDifference=Math.abs(h.height-k.height);
   }else{
     const d=index.trace(p,q,left,Infinity),e=index.trace(p,q,right,Infinity),partition=cuts([0,1,...d.flatMap(r=>[r.lo,r.hi]),...e.flatMap(r=>[r.lo,r.hi])]);
     for(let i=1;i<partition.length;i++){
       const lo=partition[i-1],hi=partition[i],m=(lo+hi)/2,f=choose(d,m)?.face,g=choose(e,m)?.face,l=length*(hi-lo);
       if(!f&&!g)uncovered+=l;
       if(f&&g){overlap+=l;for(const x of [lo,hi]){const u=mix(p,q,x);maxLevelDifference=Math.max(maxLevelDifference,Math.abs(f.plane(u[0],u[2])-g.plane(u[0],u[2])));}}
     }
   }
   return {...t,uncovered,overlap,maxLevelDifference,missingEndpoint,
     contactFlag:uncovered>.00005||maxLevelDifference>.01||missingEndpoint||Math.abs(t.verticalGap)>.01||t.delta===null||Math.abs(t.delta)>screen.maxStep};
 });
 return {...receipt,geometryFlag:receipt.flagged,tracks,flagged:tracks.some(t=>t.contactFlag)};
}

const choose=(list,t)=>list.find(r=>r.lo-EPS<=t&&r.hi+EPS>=t);
const addRoot=(list,lo,hi,a,b,target)=>{
 if(Math.abs(b-a)<EPS)return;
 const t=lo+(hi-lo)*(target-a)/(b-a);if(t>lo+EPS&&t<hi-EPS)list.push(t);
};

// Both the deck and terrain are traced across actual triangle boundaries.
// Ground is the upper terrain envelope, independent of which deck is nearest.
function trackTerrain(a,b,road,ground,allowed,screen){
 const deck=road.trace(a,b,allowed,Infinity),land=ground.traceTop(a,b);
 const partition=cuts([0,1,...deck.flatMap(x=>[x.lo,x.hi]),...land.flatMap(x=>[x.lo,x.hi])]),results=[];
 for(let i=1;i<partition.length;i++){
   const lo=partition[i-1],hi=partition[i],mid=(lo+hi)/2,d=choose(deck,mid)?.face,g=choose(land,mid)?.face,
     y=(face,t)=>{const p=pointOn(a,b,t);return face.plane(p[0],p[2]);},
     delta=t=>y(d,t)-y(g,t);
   const subdivisions=[lo,hi];
   if(d&&g)for(const threshold of [-screen.bleed,screen.groundGap,screen.soffit])addRoot(subdivisions,lo,hi,delta(lo),delta(hi),threshold);
   const sub=cuts(subdivisions);
   for(let j=1;j<sub.length;j++){
     const l=sub[j-1],h=sub[j],t=(l+h)/2,gapValue=d&&g?delta(t):null;
     const category=!d?'missing-road':!g?'missing-terrain':gapValue<-screen.bleed?'terrain-bleed':
       gapValue<=screen.groundGap?(classifyOwner(g.id)==='engineered'?'fill-contact':'land-contact'):'elevated-unresolved';
     results.push({lo:l,hi:h,category,roadOwner:d?.id??null,roadTriangle:d?.triangle??null,terrainOwner:g?.id??null,terrainTriangle:g?.triangle??null,
       deck:d?[y(d,l),y(d,h)]:null,ground:g?[y(g,l),y(g,h)]:null,gap:d&&g?[delta(l),delta(h)]:null,
       bridgeObstruction:d&&g&&gapValue<screen.soffit});
   }
 }
 return results;
}

export function auditVerticalRoad(object,ground,{spans=[],sourceStations,screen=verticalScreen,includeIntervals=false}={}){
 const rows=physicalRibbonRows(object),profiles=longitudinalProfile(rows,screen),
   road=buildSweetwaterSurfaceIndex([object]),allowed=new Set([object.id]),lengths={},declaredLengths={},groundContacts=[],details=[],trackExtrema={};
 if(sourceStations&&sourceStations.length!==rows.length)throw Error('Missing packed source stations '+object.id);
 const trackNames=['left','center','right'],faceRuns={left:[],center:[],right:[]};
 let total=0,bridgeObstruction=0;const obstructionOwners=new Set(),obstructionExamples=[];
 for(let i=1;i<rows.length;i++){
   const a=rows[i-1],b=rows[i],length=gap(a.center,b.center);total+=length;
   if(length<=EPS)continue;
   const runs=trackNames.map(t=>trackTerrain(a[t],b[t],road,ground,allowed,screen));
   for(let j=0;j<runs.length;j++){
     const key=trackNames[j],stats=trackExtrema[key]??={minGap:null,maxGap:null,absFaceGrade:0,missingRoadLength:0,missingTerrainLength:0};
     for(const r of runs[j]){
       const l=gap(a[key],b[key])*(r.hi-r.lo);
       if(r.deck&&l>1e-8){
         const all=faceRuns[key],prev=all.at(-1),dy=r.deck[1]-r.deck[0];
         stats.absFaceGrade=Math.max(stats.absFaceGrade,Math.abs(dy)/l);
         if(prev&&prev.row===i-1&&prev.triangle===r.roadTriangle&&Math.abs(prev.hi-r.lo)<=EPS){prev.hi=r.hi;prev.length+=l;prev.dy+=dy;}
         else all.push({row:i-1,lo:r.lo,hi:r.hi,triangle:r.roadTriangle,length:l,dy});
       }
       if(r.gap){stats.minGap=Math.min(stats.minGap??Infinity,...r.gap);stats.maxGap=Math.max(stats.maxGap??-Infinity,...r.gap);}
       if(r.category==='missing-road')stats.missingRoadLength+=l;
       if(r.category==='missing-terrain')stats.missingTerrainLength+=l;
     }
   }
   const limits=[0,1,...runs.flatMap(v=>v.flatMap(r=>[r.lo,r.hi]))];
   const station0=sourceStations?.[i-1]??a.station,station1=sourceStations?.[i]??b.station;
   if(station1>station0)for(const s of spans)for(const bound of [s.from,s.to])if(bound>station0+EPS&&bound<station1-EPS)limits.push((bound-station0)/(station1-station0));
   const partition=cuts(limits);
   for(let j=1;j<partition.length;j++){
     const lo=partition[j-1],hi=partition[j],t=(lo+hi)/2,len=length*(hi-lo);
     const outcomes=runs.map(v=>choose(v,t)),categories=outcomes.map(r=>r.category),s=station0+(station1-station0)*t,
       declared=spans.find(r=>s>=r.from-EPS&&s<=r.to+EPS)?.kind??'unclassified',
       bridge=['bridge','open-reservation','bridge-reservation'].includes(declared),groundAll=categories.every(k=>k==='fill-contact'||k==='land-contact');
     let measured=categories.includes('missing-road')?'missing-road':categories.includes('missing-terrain')?'missing-terrain':categories.includes('terrain-bleed')?'terrain-bleed':
       groundAll?(categories.includes('fill-contact')?'fill-contact':'land-contact'):'elevated-or-partial-unresolved';
     if(bridge&&outcomes.some(r=>r.bridgeObstruction)){
       bridgeObstruction+=len;for(const r of outcomes)if(r.bridgeObstruction)obstructionOwners.add(r.terrainOwner);
       if(obstructionExamples.length<12)obstructionExamples.push({row:i-1,sourceStation:[station0+(station1-station0)*lo,station0+(station1-station0)*hi],
         owners:outcomes.filter(r=>r.bridgeObstruction).map(r=>r.terrainOwner)});
     }
     // Contact in a required open bridge span cannot count as ground support.
     if(groundAll&&!bridge)groundContacts.push(len);
     lengths[measured]=(lengths[measured]??0)+len;declaredLengths[declared]=(declaredLengths[declared]??0)+len;
     if(includeIntervals)details.push({row:i-1,lo,hi,station:[a.station+lo*length,a.station+hi*length],sourceStation:[station0+(station1-station0)*lo,station0+(station1-station0)*hi],length:len,declared,measured,
       tracks:outcomes.map(r=>({category:r.category,roadOwner:r.roadOwner,roadTriangle:r.roadTriangle,terrainOwner:r.terrainOwner,terrainTriangle:r.terrainTriangle,...Object.fromEntries(['deck','ground','gap'].map(k=>[k,r[k]?[lo,hi].map(t=>r[k][0]+(r[k][1]-r[k][0])*(t-r.lo)/(r.hi-r.lo)):null])),bridgeObstruction:r.bridgeObstruction}))});
   }
 }
 for(const key of trackNames){
   const records=faceRuns[key],changes=[];
   for(let i=1;i<records.length;i++){
     const a=records[i-1],b=records[i],continuous=a.row===b.row&&Math.abs(a.hi-b.lo)<1e-6||a.row+1===b.row&&a.hi>1-1e-6&&b.lo<1e-6;
     if(!continuous)continue;
     const before=a.dy/a.length,after=b.dy/b.length,delta=after-before,rate=delta/((a.length+b.length)/2);
     changes.push({row:b.row,t:b.lo,previousTriangle:a.triangle,triangle:b.triangle,before,after,delta,rate,lengths:[a.length,b.length]});
   }
   const s=trackExtrema[key];if(!s)continue;
   s.faceIntervals=records.length;s.maxFaceStep=Math.max(0,...changes.map(c=>Math.abs(c.delta)));
   s.maxFaceRate=Math.max(0,...changes.map(c=>Math.abs(c.rate)));
   s.maxFaceRateMin50mm=Math.max(0,...changes.filter(c=>Math.min(...c.lengths)>=.05).map(c=>Math.abs(c.rate)));
   s.faceStepsAboveScreen=changes.filter(c=>Math.abs(c.delta)>screen.maxStep).length;
   s.faceChangeExamples=changes.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)).slice(0,5);
 }
 const contactLength=groundContacts.reduce((a,b)=>a+b,0);
 return {id:object.id,rows:includeIntervals?rows:undefined,profiles:includeIntervals?profiles:Object.fromEntries(Object.entries(profiles).map(([k,{segments,changes,...v}])=>[k,v])),
   total,contactLength,contactShare:total?contactLength/total:null,measuredLengths:lengths,declaredLengths,bridgeObstruction,obstructionOwners:[...obstructionOwners],obstructionExamples,trackExtrema,
   intervals:includeIntervals?details:undefined,structurallyVerified:false};
}

// Check actual box parts on the old ramp supports. The whole rotated box
// footprint is compared to ground extrema, not just the centre. This is
// founding/contact screening only; it cannot prove deep bearing/engineering.
export function auditRampPiers(layout,rampObjects,groundObjects=sweetwaterGroundOwners(layout),{prefix='south-bay-pier-ramp-i5-sr54-1-',screen=verticalScreen}={}){
 const ground=landSurvey(groundObjects),road=buildSweetwaterSurfaceIndex(rampObjects);
 return layout.objects.filter(o=>o.id.startsWith(prefix)&&o.solid).map(o=>{
   const [x,y,z]=o.position,[sx,sy,sz]=o.size,c=Math.cos(o.yaw*Math.PI/180),s=Math.sin(o.yaw*Math.PI/180);
   // Do not pretend multi-part or sloped structures are these simple boxes.
   const p=o.parts?.length===1&&o.parts[0].shape==='box'?o.parts[0]:null;
   if(!p||p.position[0]!==0||p.position[2]!==0||p.size[0]!==1||p.size[2]!==1||p.yaw||p.rotation)return {id:o.id,unresolved:'Not a single full-volume upright box'};
   const bottom=y+(p.position[1]-p.size[1]/2)*sy,top=y+(p.position[1]+p.size[1]/2)*sy,
     bounds=ground.footprint(x,z,sx,sz,o.yaw),probes=[[0,0],[-.5,-.5],[-.5,.5],[.5,-.5],[.5,.5]].map(([i,j])=>{
       const q=[x+c*i*sx+s*j*sz,top,z-s*i*sx+c*j*sz],h=road.point(q);
       return {point:q,deckOwner:h?.id??null,topToDeck:h?h.height-top:null};
     });
   return {id:o.id,bottom,top,foundationGround:bounds??null,foundationGap:bounds?bottom-bounds.low:null,
     probes,possibleDanglingBase:!bounds||bottom>bounds.low+screen.bleed,
     topGapExceedsNominalSoffit:probes.some(q=>q.topToDeck===null||q.topToDeck>screen.soffit+screen.bleed),
     deckLoadPathUnverified:probes.some(q=>q.topToDeck===null||q.topToDeck>screen.bleed),
     possibleRoadProtrusion:probes.some(q=>q.topToDeck!==null&&q.topToDeck<-screen.bleed),structurallyVerified:false};
 });
}

// Independent vertical-only comparison fit for a measured kink. This is
// deliberately NOT an installed-road editor. Endpoints can lie inside
// physical chords, so a symmetric transition does not inherit arbitrary
// serialization knot spacing. Keep the entire original XZ boundary (all
// original knots plus linear subdivisions). Match the incoming/outgoing
// centre slopes and endpoint heights with a cubic Hermite vertical curve.
export function fitVerticalTransition(rows,start,end,{spacing=1,screen=verticalScreen}={}){
 if(!(start>rows[0].station&&end<rows.at(-1).station&&end>start&&spacing>0))throw RangeError('Invalid interior vertical curve window');
 const sample=(s,side)=>{
   let i=rows.findIndex(r=>r.station>s+EPS)-1;
   if(i<0)i=rows.length-2;
   if(side==='before'&&i>0&&Math.abs(rows[i].station-s)<=EPS)i--;
   const a=rows[i],b=rows[i+1],t=(s-a.station)/(b.station-a.station);
   const left=mix(a.left,b.left,t),right=mix(a.right,b.right,t),center=mix(left,right,.5);
   return {station:s,left,right,center,width:gap(left,right),grade:(b.center[1]-a.center[1])/(b.station-a.station)};
 };
 const a=sample(start,'before'),b=sample(end,'after'),L=end-start,y0=a.center[1],y1=b.center[1],
   // y(t)=A t^3+B t^2+C t+D.
   A=2*(y0-y1)+L*(a.grade+b.grade),B=3*(y1-y0)-L*(2*a.grade+b.grade),C=L*a.grade,D=y0,
   y=t=>((A*t+B)*t+C)*t+D,grade=t=>((3*A*t+2*B)*t+C)/L,
   extreme=[0,1,...(Math.abs(A)>EPS&&-B/(3*A)>0&&-B/(3*A)<1?[-B/(3*A)]:[])];
 const count=Math.ceil(L/spacing),stations=cuts([...rows.map(r=>r.station),...Array.from({length:count+1},(_,i)=>start+i/count*L)]);
 let maxCorrection=0;
 const fitted=stations.map((s,i)=>{
   const q=sample(s,s===rows.at(-1).station?'before':'after');
   if(s>=start-EPS&&s<=end+EPS){
     const correction=y((s-start)/L)-q.center[1];maxCorrection=Math.max(maxCorrection,Math.abs(correction));
     // Preserve the measured cross-section roll, never invent a narrower
     // shoulder or flatten an existing sloped section.
     for(const k of ['left','center','right'])q[k][1]+=correction;
   }
   return {...q,row:i};
 });
 const gradeExtrema=extreme.map(grade),maxAbsGrade=Math.max(...gradeExtrema.map(Math.abs)),
   maxRate=Math.max(Math.abs(2*B),Math.abs(6*A+2*B))/(L*L);
 return {activation:false,window:[start,end],rows:fitted,maxCorrection,analytic:{endpointGrades:[a.grade,b.grade],gradeExtrema,maxAbsGrade,maxRate,
   acceptedCenter:maxAbsGrade<=screen.maxGrade+.0001&&maxRate<=screen.maxRate},profiles:longitudinalProfile(fitted,screen),
   pending:'Compare physical fill and upper/lower crossing clearances before regenerating any authoritative geometry; trial only.'};
}
