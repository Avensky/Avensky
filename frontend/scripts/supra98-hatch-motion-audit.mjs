import { Box3, Line3, Matrix4, Vector3 } from 'three';
import { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import { prepareSupra98VarisKitCandidate } from '../src/vehicles/tools/supra98VarisKit.ts';

// Review-only. Audit the existing runtime preview transform over the actual
// complete stock and mounted hatch, not a second estimated hinge or an export.
// Source coordinates use the separately authored 1.25 A80 scale.
const MM = 1250, MIN_SEGMENT_MM = .5, SEATED_MAX_DEG = 5;
const shared = ['boot_ok001','stiv_r34_tailgateglass','boot_ok001_1','boot_ok001_3','boot_ok001_4'];
const stockNames = ['boot_ok001_2','bonnet_ok001_2',...shared];
const fittedNames = ['varis-hatch-shell','factory-lamp-flange','factory-retained-trim','lamp-mount-left','lamp-mount-right'];
const hoodNames = ['varis-hood-paint','varis-hood-carbon'];
const matrixNear=(a,b)=>a.elements.every((v,i)=>Math.abs(v-b.elements[i])<1e-6);
const vector=(a,i)=>new Vector3().fromBufferAttribute(a,i);
function findMesh(root,name) {
  const matches=[];root.traverse(o=>{if(o.isMesh&&o.name===name)matches.push(o)});
  if(matches.length!==1)throw new Error('Missing or ambiguous A80 motion mesh: '+name);
  return matches[0];
}
function geometryInRoot(root,mesh) {
  const matrix=root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const geometry=mesh.geometry.clone().applyMatrix4(matrix);
  const a=geometry.attributes.position;
  if(!a||!Number.isInteger(a.count)||!a.count||!Array.from(a.array).every(Number.isFinite)||
    (geometry.index?geometry.index.count:a.count)%3||
    (geometry.index&&Array.from(geometry.index.array).some(i=>!Number.isInteger(i)||i<0||i>=a.count))) {
    geometry.dispose();throw new Error('Invalid A80 motion surface: '+mesh.name);
  }
  geometry.computeBoundingBox();
  return geometry;
}
function crossings(moving,stationary) {
  const tri=new ExtendedTriangle(),line=new Line3(),bounds=new Box3(),a=moving.attributes.position,idx=moving.index;
  let count=0,maxSegmentMm=0;
  if(!moving.boundingBox.intersectsBox(stationary.geometry.boundingBox))return {count,maxSegmentMm};
  for(let i=0;i<(idx?.count??a.count);i+=3){
    for(let k=0;k<3;k++) [tri.a,tri.b,tri.c][k].copy(vector(a,idx?idx.getX(i+k):i+k));
    tri.needsUpdate=true;bounds.setFromPoints([tri.a,tri.b,tri.c]);
    stationary.bvh??=new MeshBVH(stationary.geometry,{indirect:true});
    stationary.bvh.shapecast({
      intersectsBounds:b=>b.intersectsBox(bounds),
      intersectsTriangle:other=>{
        line.start.set(0,0,0);line.end.set(0,0,0);
        if(tri.intersectsTriangle(other,line,true)){
          const mm=line.distance()*MM;
          if(mm>MIN_SEGMENT_MM){count++;maxSegmentMm=Math.max(maxSegmentMm,mm);}
        }
        return false;
      }
    });
  }
  return {count,maxSegmentMm};
}
const identity=new Matrix4();
function boxGap(a,b){
  return Math.hypot(...['x','y','z'].map(k=>Math.max(0,a.min[k]-b.max[k],b.min[k]-a.max[k])));
}
// An exact triangle-distance query at a pose. A bounded search returning
// no nearer surface certifies the requested distance bound for this pair;
// it does not establish closed-volume or native collision behavior.
function probeSeparation(g,fixed,threshold) {
  if(boxGap(g.boundingBox,fixed.geometry.boundingBox)>=threshold)return;
  fixed.bvh??=new MeshBVH(fixed.geometry,{indirect:true});
  g.boundsTree??=new MeshBVH(g,{indirect:true});
  const h=fixed.bvh.closestPointToGeometry(g,identity,{},null,0,threshold);
  if(h&&h.distance<threshold)return h.distance*MM;
}
function surfaceRows(root,objects,stationary,probe,measureSegments=true) {
  const out=new Map();
  for(const [mesh,role] of objects){
    const g=geometryInRoot(root,mesh);
    try {
      for(const fixed of stationary) {
        if(probe){
          const distanceMm=probeSeparation(g,fixed,probe.threshold);
          if(distanceMm!==undefined)probe.near.push({moving:role,fixed:fixed.name,distanceMm});
        }
        if(!measureSegments)continue;
        const h=crossings(g,fixed);if(!h.count)continue;
        const key=JSON.stringify([role,fixed.id]);
        const old=out.get(key)??{moving:role,fixed:fixed.name,fixedId:fixed.id,count:0,maxSegmentMm:0};
        old.count+=h.count;old.maxSegmentMm=Math.max(old.maxSegmentMm,h.maxSegmentMm);out.set(key,old);
      }
    }finally{g.dispose();}
  }
  return out;
}
function delta(stock,kit) {
  const rows=[];
  for(const [k,v] of kit) {
    const base=stock.get(k);
    if(!base||v.maxSegmentMm>base.maxSegmentMm+1)
      rows.push({...v,baselineMaxSegmentMm:base?.maxSegmentMm??0,kind:base?'raised-segment':'new-pair'});
  }
  return rows;
}
function local(root,o){return root.matrixWorld.clone().invert().multiply(o.matrixWorld)}
/** One sampled geometric review using the exact adapter. Shared glass, lamp,
 * plastic and trim travel with the shell. The source paint and badge are
 * measured even while masked (stock baseline). No GPU, continuous collision,
 * physical hinge hardware or gameplay admission is certified by this audit.
 * Segment length is not penetration depth; point, coplanar and sub-.5 mm
 * contacts are not counted. An inherited intersection remains an open hold.
 */
export function auditSupra98HatchMotion(factory,kit,{stepDegrees=1,maxDegrees=80,verifySurfaceBounds=stepDegrees<=.25}={}){
  if(typeof verifySurfaceBounds!=='boolean'||![.03125,.0625,.125,.25,.5,1,2,4,5,10].includes(stepDegrees)||!Number.isInteger(maxDegrees)||
    maxDegrees<0||maxDegrees>80||maxDegrees%stepDegrees)throw new Error('Invalid hatch audit angle range');
  factory.updateWorldMatrix(true,true);
  const source=stockNames.map(name=>findMesh(factory,name)),stockSet=new Set(source);
  const stationary=[],hoodFixed=[];
  let control;
  try{
    // Keep individual fixed meshes separate even if imported names repeat.
    // The stock hood remains a conservative stationary surface; add the
    // candidate hood separately below rather than remove possible contacts.
    factory.traverse(o=>{if(o.isMesh&&!stockSet.has(o))stationary.push({id:stationary.length,name:o.name,geometry:geometryInRoot(factory,o)});});
    control=prepareSupra98VarisKitCandidate(factory,kit);
    control.select('varis-shallow-clean');
    const additions=fittedNames.map(n=>findMesh(factory,n)),hood=hoodNames.map(n=>findMesh(factory,n));
    // The candidate hood is held at rest throughout; cache the actual
    // additional surfaces instead of rebuilding their BVHs at each pose.
    for(const [i,m] of hood.entries())hoodFixed.push({id:stationary.length+i,name:m.name,geometry:geometryInRoot(factory,m)});
    const candidateFixed=[...stationary,...hoodFixed];
    const stock=source.map((m,i)=>[m,i===0?'outer':i===1?'stock-badge':m.name]);
    const fittedSupport=findMesh(factory,'varis-fitted-seat-supports');
    const candidate=[...additions.map(m=>[m,'outer']),...source.slice(2,-1).map(m=>[m,m.name]),[fittedSupport,'boot_ok001_4']];
    const all=[...source,...additions,fittedSupport],rest=all.map(m=>local(factory,m)),hingeRest=rest[0].clone();
    const restBounds=new Box3();
    for(const m of all){const g=geometryInRoot(factory,m);try{restBounds.union(g.boundingBox);}finally{g.dispose();}}
    const motion=[],reverseSamples=new Map(),glass=findMesh(factory,'stiv_r34_tailgateglass'),glassRest=geometryInRoot(factory,glass);
    let tail;
    try{const a=glassRest.attributes.position;tail=vector(a,0);for(let i=1;i<a.count;i++){const x=vector(a,i);if(x.z<tail.z)tail=x;}}
    finally{glassRest.dispose();}
    let previousLift=-Infinity,openAxis,openRadius,cellBound;
    // The exact corrected preview is a single fixed X-axis rotation. For
    // a sample cell, any point can travel at most 2 r sin(half-step/2);
    // a distance larger than that bound proves no triangle intersection
    // within that cell. Validate that the observed pose really uses the
    // same axis before trusting this conservative surface-only bound.
    for(let deg=0;deg<=maxDegrees;deg+=stepDegrees){
      control.setPreviewPose(0,deg);
      const transform=local(factory,source[0]).multiply(hingeRest.clone().invert());
      if(!all.every((m,i)=>matrixNear(local(factory,m),transform.clone().multiply(rest[i]))))
        throw new Error('A80 hatch components do not share a rigid pose');
      const liftMm=(tail.clone().applyMatrix4(transform).y-tail.y)*MM;
      if(liftMm<previousLift-1e-4)throw new Error('A80 opening reverses rear glass lift');previousLift=liftMm;
      let stockProbe,candidateProbe;
      if(deg>=SEATED_MAX_DEG&&verifySurfaceBounds){
        const a=deg*Math.PI/180,c=1-Math.cos(a),s=Math.sin(a),den=c*c+s*s,
          t=new Vector3().setFromMatrixPosition(transform);
        if(!openAxis){
          openAxis=new Vector3(0,(c*t.y-s*t.z)/den,(s*t.y+c*t.z)/den);
          openRadius=Math.hypot(Math.max(Math.abs(restBounds.min.y-openAxis.y),Math.abs(restBounds.max.y-openAxis.y)),
            Math.max(Math.abs(restBounds.min.z-openAxis.z),Math.abs(restBounds.max.z-openAxis.z)));
          cellBound=2*openRadius*Math.sin(stepDegrees*Math.PI/180/4)+.1/MM;
        }
        const expected=new Matrix4().makeTranslation(0,openAxis.y,openAxis.z).multiply(new Matrix4().makeRotationX(a))
          .multiply(new Matrix4().makeTranslation(0,-openAxis.y,-openAxis.z));
        if(!matrixNear(transform,expected))throw new Error('A80 fixed open rotation axis changed');
        stockProbe={threshold:cellBound,near:[]};candidateProbe={threshold:cellBound,near:[]};
      }
      if([0,5,40,80].includes(deg))reverseSamples.set(deg,all.map(m=>local(factory,m)));
      const base=surfaceRows(factory,stock,stationary,stockProbe),next=surfaceRows(factory,candidate,candidateFixed,candidateProbe);
      const changes=delta(base,next);
      motion.push({degrees:deg,liftMm,stock:[...base.values()],candidate:[...next.values()],changes,
        ...(stockProbe?{surfaceBound:{stockNear:stockProbe.near,candidateNear:candidateProbe.near}}:{})});
    }
    // Refine only sample cells whose conservative distance bound was not
    // established. The original pose receipt is retained; each subdivision
    // uses a fresh exact distance query with the smaller movement bound.
    let stockRefinedCells=0,candidateRefinedCells=0,refinementQueries=0,refinementPointNear=0;
    function certifyInterval(objects,fixed,lo,hi,depth){
      if(hi===lo)return false;
      const deg=(lo+hi)/2,a=deg*Math.PI/180;
      control.setPreviewPose(0,deg);
      const transform=local(factory,source[0]).multiply(hingeRest.clone().invert()),
        expected=new Matrix4().makeTranslation(0,openAxis.y,openAxis.z).multiply(new Matrix4().makeRotationX(a))
        .multiply(new Matrix4().makeTranslation(0,-openAxis.y,-openAxis.z));
      if(!matrixNear(transform,expected)||!all.every((m,i)=>matrixNear(local(factory,m),transform.clone().multiply(rest[i]))))
        throw new Error('A80 refinement changed rigid motion');
      const probe={threshold:2*openRadius*Math.sin((hi-lo)*Math.PI/180/4)+.1/MM,near:[]};
      refinementQueries++;surfaceRows(factory,objects,fixed,probe,false);
      if(!probe.near.length)return true;
      if(probe.near.some(n=>n.distanceMm<=.1)){refinementPointNear++;return false;}
      if(depth===0)return false;
      const left=certifyInterval(objects,fixed,lo,deg,depth-1),right=certifyInterval(objects,fixed,deg,hi,depth-1);
      return left&&right;
    }
    for(const x of motion.filter(x=>x.surfaceBound)){
      const lo=Math.max(SEATED_MAX_DEG,x.degrees-stepDegrees/2),hi=Math.min(maxDegrees,x.degrees+stepDegrees/2);
      if(hi<=lo)continue;
      const mid=(lo+hi)/2;
      const refine=(objects,fixed)=>{
        const left=certifyInterval(objects,fixed,lo,mid,2),right=certifyInterval(objects,fixed,mid,hi,2);
        return left&&right;
      };
      if(x.surfaceBound.stockNear.length&&refine(stock,stationary))stockRefinedCells++;
      if(x.surfaceBound.candidateNear.length&&refine(candidate,candidateFixed))candidateRefinedCells++;
    }
    for(const [deg,matrices] of [...reverseSamples.entries()].reverse()){
      control.setPreviewPose(0,deg);
      if(!all.every((m,i)=>matrixNear(local(factory,m),matrices[i])))throw new Error('A80 reverse pose differs from opening');
    }
    control.setPreviewPose(0,0);
    if(!all.every((m,i)=>matrixNear(local(factory,m),rest[i])))throw new Error('A80 hatch failed to restore exact rest');
    const stockContactAngles=motion.filter(x=>x.stock.length).length,candidateContactAngles=motion.filter(x=>x.candidate.length).length;
    const pairChanges=motion.flatMap(x=>x.changes.map(c=>({degrees:x.degrees,...c})));
    // The closed source has inherited overlapping meshes. They remain a hold
    // for physical certification, but must not create a new pair or worse
    // segment as the hatch unseats. After five degrees require no measured
    // segment for either complete assembly, not merely relative parity.
    const seat=motion[0], seatedChanges=[];let maxSeatedSegmentIncreaseMm=0;
    const key=c=>JSON.stringify([c.moving,c.fixedId]);
    for(const x of motion.filter(x=>x.degrees<SEATED_MAX_DEG)){
      for(const variant of ['stock','candidate']){
        const baseline=new Map(seat[variant].map(c=>[key(c),c]));
        for(const current of x[variant]){
          const original=baseline.get(key(current));
          maxSeatedSegmentIncreaseMm=Math.max(maxSeatedSegmentIncreaseMm,current.maxSegmentMm-(original?.maxSegmentMm??0));
          if(!original||current.maxSegmentMm>original.maxSegmentMm+1)
            seatedChanges.push({degrees:x.degrees,variant,...current,closedMaxSegmentMm:original?.maxSegmentMm??0});
        }
      }
    }
    const stockOpenContactAngles=motion.filter(x=>x.degrees>=SEATED_MAX_DEG&&x.stock.length).length,
      candidateOpenContactAngles=motion.filter(x=>x.degrees>=SEATED_MAX_DEG&&x.candidate.length).length;
    const openProbes=motion.filter(x=>x.surfaceBound),
      stockDirectBoundCells=openProbes.filter(x=>!x.surfaceBound.stockNear.length).length,
      candidateDirectBoundCells=openProbes.filter(x=>!x.surfaceBound.candidateNear.length).length,
      stockPointNearAngles=openProbes.filter(x=>x.surfaceBound.stockNear.some(n=>n.distanceMm<=.1)).length,
      candidatePointNearAngles=openProbes.filter(x=>x.surfaceBound.candidateNear.some(n=>n.distanceMm<=.1)).length;
    const correctedOpenRange=stepDegrees<=1&&maxDegrees===80&&!stockOpenContactAngles&&!candidateOpenContactAngles&&!stockPointNearAngles&&!candidatePointNearAngles&&!refinementPointNear;
    // Report a clear open range separately from the remaining closed-seat
    // hold. Never treat either as a live/physical admission decision.
    return {status:correctedOpenRange?(seatedChanges.length?'sampled-open-range-clear-closed-seat-growth-held':'sampled-open-range-clear-closed-seat-held'):
      candidateContactAngles||stockContactAngles?'held-sampled-contact':'sampled-no-segment-contact-not-runtime-clearance',
      seatReleaseDegrees:SEATED_MAX_DEG,stockOpenContactAngles,candidateOpenContactAngles,maxSeatedSegmentIncreaseMm,seatedChanges,
      surfaceBoundOpenCells:openProbes.length,stockDirectBoundCells,candidateDirectBoundCells,
      stockBoundCells:stockDirectBoundCells+stockRefinedCells,candidateBoundCells:candidateDirectBoundCells+candidateRefinedCells,
      stockRefinedCells,candidateRefinedCells,refinementQueries,refinementPointNear,
      stockPointNearAngles,candidatePointNearAngles,cellMovementBoundMm:cellBound===undefined?null:cellBound*MM,
      reverseCheckedPoses:reverseSamples.size,
      samples:motion.length,stepDegrees,stockContactAngles,candidateContactAngles,
      newPairAngles:motion.filter(x=>x.changes.some(c=>c.kind==='new-pair')).length,
      raisedSegmentAngles:motion.filter(x=>x.changes.some(c=>c.kind==='raised-segment')).length,
      movingStockMeshes:stock.length,movingCandidateMeshes:candidate.length,stationaryMeshes:stationary.length,
      rearGlassLiftMm:motion.at(-1).liftMm,pairChanges,motion};
  }finally{control?.dispose();for(const item of [...stationary,...hoodFixed])item.geometry.dispose();}
}

/** Independently certify the newly seated mirrored support pair, including
 * closed position. This changes no source or candidate model bytes and
 * does not waive the other inherited stock/interior seat overlaps. */
export function auditVarisSeatSupportFit(factory,kit) {
  factory.updateWorldMatrix(true,true);const stationary=[],extra=[],stockSet=new Set(stockNames.map(n=>findMesh(factory,n)));
  const old=findMesh(factory,'boot_ok001_4');let control;
  const record=(mesh,list)=>{const r={id:list.length,name:mesh.name,geometry:geometryInRoot(factory,mesh)};list.push(r);return r;};
  try {
    factory.traverse(o=>{if(o.isMesh&&!stockSet.has(o))record(o,stationary);});
    const body=stationary.find(x=>x.name==='body002_5'),outer=stationary.find(x=>x.name==='body002_3');
    if(!body||!outer)throw new Error('A80 seat surfaces missing');
    const original=geometryInRoot(factory,old);
    let stockSeat;
    try{stockSeat=crossings(original,body);}finally{original.dispose();}
    control=prepareSupra98VarisKitCandidate(factory,kit);control.select('varis-shallow-clean');
    for(const name of hoodNames)record(findMesh(factory,name),stationary);
    const fitted=findMesh(factory,'varis-fitted-seat-supports'),shell=record(findMesh(factory,'varis-hatch-shell'),extra);
    const attachment=[],geometry=geometryInRoot(factory,fitted),bounds=geometry.boundingBox.clone();
    try{
      const p=geometry.attributes.position;
      for(const side of [-1,1]){
        const island=geometry.clone();
        try {
          const indices=[];for(let i=0;i<geometry.index.count;i+=3){const v=[0,1,2].map(j=>geometry.index.getX(i+j));
            if(v.every(j=>Math.sign(p.getX(j))===side))indices.push(...v);}
          if(indices.length!==57)throw new Error('A80 fitted support island changed');
          island.setIndex(indices);island.computeBoundingBox();
          const contact=crossings(island,shell);
          const bodyMm=probeSeparation(island,body,.1)??125,outerMm=probeSeparation(island,outer,.1)??125;
          attachment.push({side,shellContact:contact,bodyMm,outerMm});
        }finally{island.dispose();}
      }
      // Apart from the fitted mounting shell, the stop pair must not add
      // contacts to the retained moving cabin trim, lamp, glazing or tabs.
      for(const name of [...shared.slice(0,-1),...fittedNames.slice(1)])record(findMesh(factory,name),extra);
      const movingContacts=extra.slice(1).flatMap(f=>{
        const h=crossings(geometry,f),near=probeSeparation(geometry,f,.1/MM);
        return h.count||near!==undefined?[{fixed:f.name,...h,distanceMm:near}]:[];
      });
      const rest=local(factory,fitted);
      control.setPreviewPose(0,5);
      const transform=local(factory,fitted).multiply(rest.clone().invert()),a=5*Math.PI/180,c=1-Math.cos(a),s=Math.sin(a),den=c*c+s*s,
        t=new Vector3().setFromMatrixPosition(transform),axis=new Vector3(0,(c*t.y-s*t.z)/den,(s*t.y+c*t.z)/den);
      const radius=Math.hypot(Math.max(Math.abs(bounds.min.y-axis.y),Math.abs(bounds.max.y-axis.y)),
        Math.max(Math.abs(bounds.min.z-axis.z),Math.abs(bounds.max.z-axis.z)));
      let queries=0,subdivisions=0,certified=0;const unresolved=[];
      function certify(lo,hi,depth){
        const deg=(lo+hi)/2,rad=deg*Math.PI/180;
        control.setPreviewPose(0,deg);
        const observed=local(factory,fitted).multiply(rest.clone().invert()),expected=new Matrix4().makeTranslation(0,axis.y,axis.z)
          .multiply(new Matrix4().makeRotationX(rad)).multiply(new Matrix4().makeTranslation(0,-axis.y,-axis.z));
        if(!matrixNear(observed,expected))throw new Error('A80 support did not follow fixed hatch axis');
        const probe={threshold:2*radius*Math.sin((hi-lo)*Math.PI/180/4)+.1/MM,near:[]};
        queries++;surfaceRows(factory,[[fitted,'fitted-seat-supports']],stationary,probe,false);
        if(!probe.near.length)return true;
        if(depth===0||probe.near.some(x=>x.distanceMm<=.1)){unresolved.push({lo,hi,near:probe.near});return false;}
        subdivisions++;const mid=(lo+hi)/2,left=certify(lo,mid,depth-1),right=certify(mid,hi,depth-1);
        return left&&right;
      }
      for(let degree=0;degree<80;degree++)if(certify(degree,degree+1,7))certified++;
      control.setPreviewPose(0,0);
      if(!matrixNear(local(factory,fitted),rest))throw new Error('A80 support failed closed restoration');
      return {stockSeat,attachment,movingContacts,certified,intervals:80,queries,subdivisions,unresolved,
        status:attachment.every(x=>x.shellContact.count>0&&x.bodyMm>.1&&x.bodyMm<2&&x.outerMm>.1)&&!movingContacts.length&&certified===80?'fitted-supports-surface-clear-review-only':'held-seat-support-fit'};
    }finally{geometry.dispose();}
  }finally{control?.dispose();for(const item of [...stationary,...extra])item.geometry.dispose();}
}
