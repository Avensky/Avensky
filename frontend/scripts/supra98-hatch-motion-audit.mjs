import { Box3, Line3, Vector3 } from 'three';
import { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import { prepareSupra98VarisKitCandidate } from '../src/vehicles/tools/supra98VarisKit.ts';

// Review-only. Audit the existing runtime preview transform over the actual
// complete stock and mounted hatch, not a second estimated hinge or an export.
// Source coordinates use the separately authored 1.25 A80 scale.
const MM = 1250, MIN_SEGMENT_MM = .5;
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
function surfaceRows(root,objects,stationary) {
  const out=new Map();
  for(const [mesh,role] of objects){
    const g=geometryInRoot(root,mesh);
    try {
      for(const fixed of stationary) {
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
export function auditSupra98HatchMotion(factory,kit,{stepDegrees=1,maxDegrees=80}={}){
  if(!Number.isInteger(stepDegrees)||stepDegrees<1||stepDegrees>10||!Number.isInteger(maxDegrees)||
    maxDegrees<0||maxDegrees>80||maxDegrees%stepDegrees)throw new Error('Invalid hatch audit angle range');
  factory.updateWorldMatrix(true,true);
  const source=stockNames.map(name=>findMesh(factory,name)),stockSet=new Set(source);
  const stationary=[];
  let control;
  try{
    // Keep individual fixed meshes separate even if imported names repeat.
    // The stock hood remains a conservative stationary surface; add the
    // candidate hood separately below rather than remove possible contacts.
    factory.traverse(o=>{if(o.isMesh&&!stockSet.has(o))stationary.push({id:stationary.length,name:o.name,geometry:geometryInRoot(factory,o)});});
    control=prepareSupra98VarisKitCandidate(factory,kit);
    control.select('varis-shallow-clean');
    const additions=fittedNames.map(n=>findMesh(factory,n)),hood=hoodNames.map(n=>findMesh(factory,n));
    const stock=source.map((m,i)=>[m,i===0?'outer':i===1?'stock-badge':m.name]);
    const candidate=[...additions.map(m=>[m,'outer']),...source.slice(2).map(m=>[m,m.name])];
    const all=[...source,...additions],rest=all.map(m=>local(factory,m)),hingeRest=rest[0].clone();
    const motion=[],glass=findMesh(factory,'stiv_r34_tailgateglass'),glassRest=geometryInRoot(factory,glass);
    let tail;
    try{const a=glassRest.attributes.position;tail=vector(a,0);for(let i=1;i<a.count;i++){const x=vector(a,i);if(x.z<tail.z)tail=x;}}
    finally{glassRest.dispose();}
    let previousLift=-Infinity;
    for(let deg=0;deg<=maxDegrees;deg+=stepDegrees){
      control.setPreviewPose(0,deg);
      const transform=local(factory,source[0]).multiply(hingeRest.clone().invert());
      if(!all.every((m,i)=>matrixNear(local(factory,m),transform.clone().multiply(rest[i]))))
        throw new Error('A80 hatch components do not share a rigid pose');
      const liftMm=(tail.clone().applyMatrix4(transform).y-tail.y)*MM;
      if(liftMm<previousLift-1e-4)throw new Error('A80 opening reverses rear glass lift');previousLift=liftMm;
      const base=surfaceRows(factory,stock,stationary),next=surfaceRows(factory,candidate,stationary);
      // Candidate hood is held at rest. Check it too; it is not part of the
      // stock stationary geometry and must not intersect the moving hatch.
      const extraFixed=[];
      try{
        for(const [i,m] of hood.entries())extraFixed.push({id:stationary.length+i,name:m.name,geometry:geometryInRoot(factory,m)});
        for(const [k,v] of surfaceRows(factory,candidate,extraFixed))next.set(k,v);
      }
      finally{for(const e of extraFixed)e.geometry.dispose();}
      const changes=delta(base,next);
      motion.push({degrees:deg,liftMm,stock:[...base.values()],candidate:[...next.values()],changes});
    }
    control.setPreviewPose(0,0);
    if(!all.every((m,i)=>matrixNear(local(factory,m),rest[i])))throw new Error('A80 hatch failed to restore exact rest');
    const stockContactAngles=motion.filter(x=>x.stock.length).length,candidateContactAngles=motion.filter(x=>x.candidate.length).length;
    const pairChanges=motion.flatMap(x=>x.changes.map(c=>({degrees:x.degrees,...c})));
    return {status:candidateContactAngles?'held-sampled-contact':'sampled-no-segment-contact-not-runtime-clearance',
      samples:motion.length,stepDegrees,stockContactAngles,candidateContactAngles,
      newPairAngles:motion.filter(x=>x.changes.some(c=>c.kind==='new-pair')).length,
      raisedSegmentAngles:motion.filter(x=>x.changes.some(c=>c.kind==='raised-segment')).length,
      movingStockMeshes:stock.length,movingCandidateMeshes:candidate.length,stationaryMeshes:stationary.length,
      rearGlassLiftMm:motion.at(-1).liftMm,pairChanges,motion};
  }finally{control?.dispose();for(const item of stationary)item.geometry.dispose();}
}
