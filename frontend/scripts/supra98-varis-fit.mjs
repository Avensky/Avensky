import { Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, Line3, Matrix4, Ray, Vector3 } from 'three';
import { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';

// Offline fit only. No model bytes, garage option, attachment, or save mapping.
// The approved factory and donor objects must be supplied by the caller.
const STOCK = ['bonnet_ok001_1', 964, 3222, 0x5e884ec5];
const PAINT = ['varis_BHood6a_Paint_Geo_lodA_Hood6a_Paint_Geo_lodA_Toy_66c4e47', 712, 3378, 0x3edde8c5];
const CARBON = ['varis_BHood6a_Carbon1_Geo_lodA_Hood6a_Carbon1_Geo_lodA_7faa220', 463, 2304, 0x3e546d9e];
const KNOTS = [.015,.04,.08,.12,.16,.24,.32,.4,.48,.56,.64,.72,.8,.84,.87,.89,.905,.92,.94,.96,.985];
const PHYSICAL_MM = 1250; // A80 factory source coordinates, at the separate 1.25 registration.
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const finite = p => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

function signature(index) {
  let h = 2166136261;
  for (const i of index.array) h = Math.imul(h ^ i, 16777619) >>> 0;
  return h;
}
function extract(root, [name, vertices, indices, fingerprint]) {
  if (!root?.isObject3D) throw new Error('A80 fit needs both verified source scenes');
  root.updateMatrixWorld(true);
  const matches = [];
  root.traverse(o => { if (o.isMesh && o.name === name) matches.push(o); });
  if (matches.length !== 1) throw new Error('A80 fit mesh missing or ambiguous: ' + name);
  const mesh = matches[0], geo = mesh.geometry;
  if (geo.attributes.position?.count !== vertices || geo.index?.count !== indices ||
      signature(geo.index) !== fingerprint || geo.attributes.normal?.count !== vertices ||
      geo.attributes.uv?.count !== vertices) throw new Error('A80 fit topology changed: ' + name);
  const matrix = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const points = Array.from({length: vertices}, (_, i) =>
    new Vector3().fromBufferAttribute(geo.attributes.position, i).applyMatrix4(matrix));
  if (!points.every(finite)) throw new Error('A80 fit contains non-finite coordinates');
  return { mesh, matrix, points, indices: geo.index.array, bounds: new Box3().setFromPoints(points) };
}
const zAt = (g, t) => g.bounds.min.z + t * (g.bounds.max.z - g.bounds.min.z);

// Intersect the actual indexed triangles, not just vertex bins or box corners.
function section(g, z) {
  const hits = [];
  for (let i = 0; i < g.indices.length; i += 3) {
    for (let e = 0; e < 3; ++e) {
      const a = g.points[g.indices[i+e]], b = g.points[g.indices[i+(e+1)%3]];
      if (a.z === b.z || z < Math.min(a.z,b.z) || z > Math.max(a.z,b.z)) continue;
      hits.push(a.clone().lerp(b, (z-a.z)/(b.z-a.z)));
    }
  }
  if (!hits.length) throw new Error('A80 fit has an empty perimeter section');
  const min = Math.min(...hits.map(p=>p.x)), max = Math.max(...hits.map(p=>p.x));
  const left = Math.max(...hits.filter(p=>p.x<=min+.002).map(p=>p.y));
  const right = Math.max(...hits.filter(p=>p.x>=max-.002).map(p=>p.y));
  return { c:(min+max)/2, w:(max-min)/2, y:(left+right)/2 };
}

function fitMap(stock, paint) {
  const sw = stock.bounds.max.x-stock.bounds.min.x, dw = paint.bounds.max.x-paint.bounds.min.x;
  const sz = stock.bounds.max.z-stock.bounds.min.z, dz = paint.bounds.max.z-paint.bounds.min.z;
  const r = sw/dw, rz = sz/dz;
  if (r < .75 || r > .86 || rz < .75 || rz > .86 || !Number.isFinite(r+rz)) {
    throw new Error('A80 fit source extent changed');
  }
  const knots = KNOTS.map(t => {
    const a = section(stock,zAt(stock,t)), b = section(paint,zAt(paint,t));
    const s = a.w/b.w;
    return {t,s,dx:a.c-b.c*s,dy:a.y-b.y*r};
  });
  const mean = knots.reduce((sum,k)=>sum+k.dy,0)/knots.length;
  if (knots.some(k => !Number.isFinite(k.s+k.dx+k.dy) || k.s/r < .94 || k.s/r > 1.06 ||
      Math.abs(k.dx)>.025 || Math.abs(k.dy-mean)>.016)) throw new Error('A80 fit deformation exceeds guard');
  return p => {
    const t = (p.z-paint.bounds.min.z)/dz;
    const hi = knots.findIndex(k=>k.t>=t);
    const i = clamp(hi < 0 ? knots.length-1 : hi,1,knots.length-1);
    const l = knots[i-1], h = knots[i];
    const f = clamp((t-l.t)/(h.t-l.t),0,1);
    const val = key=>l[key]+(h[key]-l[key])*f;
    const deriv = key=> t<knots[0].t || t>knots.at(-1).t ? 0 : (h[key]-l[key])/(h.t-l.t)/dz;
    return {
      position: new Vector3(p.x*val('s')+val('dx'),p.y*r+val('dy'),zAt(stock,t)),
      sx:val('s'), sy:r, sz:rz, xz:p.x*deriv('s')+deriv('dx'), yz:deriv('dy'),
    };
  };
}

function deform(part, map) {
  const source = part.mesh.geometry;
  // Unknown/morph/skinned/tangent-bearing donor variants need review rather
  // than silently dropping data or applying an incorrect tangent frame.
  if (part.mesh.isSkinnedMesh || source.attributes.tangent ||
      Object.values(source.morphAttributes).some(a=>a.length)) throw new Error('Unsupported Varis donor attributes');
  const geometry = source.clone().applyMatrix4(part.matrix);
  const {position,normal} = geometry.attributes;
  const n = new Vector3();
  for (let i=0; i<position.count; i++) {
    const j = map(new Vector3().fromBufferAttribute(position,i));
    n.fromBufferAttribute(normal,i);
    // Inverse transpose of the triangular Jacobian, retaining authored
    // seam/smoothing normals rather than recalculating vertex averages.
    const nx=n.x/j.sx, ny=n.y/j.sy;
    n.set(nx,ny,(n.z-j.xz*nx-j.yz*ny)/j.sz).normalize();
    if (!finite(j.position) || !finite(n)) throw new Error('Non-finite Varis fit');
    position.setXYZ(i,j.position.x,j.position.y,j.position.z);
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  position.needsUpdate=true;
  normal.needsUpdate=true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function measure(stock, fitted) {
  const errors=[];
  for (let i=0; i<93; i++) {
    const t=.02+.96*(i+.37)/93; // withheld from the fitting knots
    const a=section(stock,zAt(stock,t)), b=section(fitted,zAt(stock,t));
    errors.push([a.w-b.w,a.y-b.y,a.c-b.c].map(x=>x*PHYSICAL_MM));
  }
  const rms = k=>Math.sqrt(errors.reduce((sum,x)=>sum+x[k]**2,0)/errors.length);
  const max = k=>Math.max(...errors.map(x=>Math.abs(x[k])));
  return { samples:errors.length, halfWidthRmsMm:rms(0), edgeHeightRmsMm:rms(1),
    centerRmsMm:rms(2), maxHalfWidthMm:max(0), maxEdgeHeightMm:max(1) };
}

/** Produces detached root-local paint and carbon geometries with their donor
 * indices and UVs intact. Does not prove neighboring panels, hinge/engine
 * clearance, textured appearance or compatibility with the garage. */
export function fitSupra98VarisHood(factoryScene, donorScene) {
  const stock=extract(factoryScene,STOCK), paint=extract(donorScene,PAINT), carbon=extract(donorScene,CARBON);
  const map=fitMap(stock,paint);
  const paintGeometry=deform(paint,map), carbonGeometry=deform(carbon,map);
  const fitted={points:Array.from({length:paintGeometry.attributes.position.count},(_,i)=>
    new Vector3().fromBufferAttribute(paintGeometry.attributes.position,i)),indices:paintGeometry.index.array};
  const audit=measure(stock,fitted);
  if (audit.halfWidthRmsMm>3 || audit.edgeHeightRmsMm>3 || audit.centerRmsMm>.5 ||
      audit.maxHalfWidthMm>12 || audit.maxEdgeHeightMm>8) {
    paintGeometry.dispose(); carbonGeometry.dispose();
    throw new Error('A80 hood held-out perimeter exceeds fit gate');
  }
  return {paint:paintGeometry,carbon:carbonGeometry,audit};
}


// Preserve the factory hood hinge rather than deriving a new pivot from the
// modified vent geometry. Match the indexed rest-space fit in roadParts.ts:
// all three bound stock hood components, including the trim and the latch.
const HOOD_TRIM = ['bonnet_ok001',38,90,1829204088];
const HOOD_LATCH = ['bonnet_ok001_3',140,204,619684413];
const CONTACT_MM = .5; // disregard isolated points and sub-mm intersection segments

function meshData(geometry,name) {
  const attribute=geometry.attributes.position;
  const points=Array.from({length:attribute.count},(_,i)=>new Vector3().fromBufferAttribute(attribute,i));
  const indices=geometry.index?.array ?? points.map((_,i)=>i);
  if (indices.length%3 || !points.every(finite) || Array.from(indices).some(i=>i<0||i>=points.length))
    throw new Error('Invalid clearance geometry');
  const bounds=new Box3();
  for(const i of indices) bounds.expandByPoint(points[i]);
  return {geometry,name,points,indices,bounds};
}

function hoodPivot(parts) {
  const bounds=new Box3();
  let minZ=Infinity, rearLow=Infinity, rearHigh=-Infinity;
  for(const part of parts) {
    bounds.union(part.bounds);
    for(const i of part.indices) {
      const p=part.points[i];
      if(p.z<minZ-1e-5) { minZ=p.z; rearLow=rearHigh=p.y; }
      else if(p.z<=minZ+1e-5) { rearLow=Math.min(rearLow,p.y); rearHigh=Math.max(rearHigh,p.y); }
    }
  }
  const center=bounds.getCenter(new Vector3());
  if(bounds.isEmpty()||!Number.isFinite(rearLow+rearHigh)) throw new Error('Cannot resolve factory hood hinge');
  return center.set(center.x,(rearLow+rearHigh)*.5,minZ);
}

function summarizeContacts(moving,fixed,pivot,degrees) {
  const pose=new Matrix4().makeTranslation(pivot.x,pivot.y,pivot.z)
    .multiply(new Matrix4().makeRotationX(-degrees*Math.PI/180))
    .multiply(new Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
  const points=moving.points.map(p=>p.clone().applyMatrix4(pose));
  const bounds=new Box3();
  for(const i of moving.indices) bounds.expandByPoint(points[i]);
  const hits=[];
  const tri=new ExtendedTriangle(), segment=new Line3(), triangleBounds=new Box3();
  for(const neighbor of fixed) {
    if(!neighbor.bounds.intersectsBox(bounds)) continue;
    neighbor.bvh ??= new MeshBVH(neighbor.geometry,{indirect:true});
    let crossings=0,maxSegmentMm=0;
    for(let i=0;i<moving.indices.length;i+=3) {
      tri.a.copy(points[moving.indices[i]]);
      tri.b.copy(points[moving.indices[i+1]]);
      tri.c.copy(points[moving.indices[i+2]]);
      tri.needsUpdate=true;
      triangleBounds.setFromPoints([tri.a,tri.b,tri.c]);
      neighbor.bvh.shapecast({
        intersectsBounds:b=>b.intersectsBox(triangleBounds),
        intersectsTriangle:other=>{
          // A coplanar intersection does not supply a meaningful crossing
          // segment; reset the output to avoid reusing the previous segment.
          segment.start.set(0,0,0); segment.end.set(0,0,0);
          if(tri.intersectsTriangle(other,segment,true)) {
            const mm=segment.distance()*PHYSICAL_MM;
            if(mm>CONTACT_MM) { crossings++; maxSegmentMm=Math.max(maxSegmentMm,mm); }
          }
          return false;
        },
      });
    }
    if(crossings) hits.push({fixed:neighbor.name,crossings,maxSegmentMm});
  }
  return hits;
}

/** Offline conservative sampled-sweep check. Compare the actual stock skin
 * with the two fitted donor skins, keeping the original three-piece hinge
 * and all fixed meshes. Intersection-segment length is NOT penetration depth.
 * A held fit must not be admitted; a clear result still requires continuous
 * motion, physical clearance, textured visual and reversible garage checks.
 * No fitted bytes, source geometry, or temporary scene are published. */
function sweepFittedHood(factoryScene,fitted) {
  const stockParts=[HOOD_TRIM,STOCK,HOOD_LATCH].map(spec=>extract(factoryScene,spec));
  const disposable=[];
  try {
    const fromStock=part=>{
      const geo=part.mesh.geometry.clone().applyMatrix4(part.matrix);
      disposable.push(geo);
      return meshData(geo,part.mesh.name);
    };
    const moving=stockParts.map(fromStock);
    const pivot=hoodPivot(moving);
    const fixed=[];
    const omitted=new Set(stockParts.map(p=>p.mesh));
    const rootInverse=factoryScene.matrixWorld.clone().invert();
    factoryScene.traverse(o=>{
      if(!o.isMesh||omitted.has(o)) return;
      const geo=o.geometry.clone().applyMatrix4(rootInverse.clone().multiply(o.matrixWorld));
      disposable.push(geo);
      fixed.push(meshData(geo,o.name));
    });
    if(!fixed.length) throw new Error('No factory neighboring geometry');
    const paint=meshData(fitted.paint,'paint'),carbon=meshData(fitted.carbon,'carbon');
    const stockSkin=moving[1],samples=[];
    // Fine sampling of the entire 0–90° hinge arc including closure, not just
    // open endpoints. This is still discrete, never a continuous-motion proof.
    for(let angle=0;angle<=90;angle++) {
      samples.push({angle,
        stock:summarizeContacts(stockSkin,fixed,pivot,angle),
        paint:summarizeContacts(paint,fixed,pivot,angle),
        carbon:summarizeContacts(carbon,fixed,pivot,angle),
      });
    }
    const reviewRequired=samples.some(row=>row.paint.length||row.carbon.length);
    return {status:reviewRequired?'held-intersection':'sampled-clear',samples,
      fixedMeshes:fixed.length, angularStepDeg:1, minimumSegmentMm:CONTACT_MM};
  } finally {
    for(const geo of disposable) geo.dispose();
  }
}

export function auditSupra98VarisHoodClearance(factoryScene,donorScene) {
  const fitted=fitSupra98VarisHood(factoryScene,donorScene);
  try { return sweepFittedHood(factoryScene,fitted); }
  finally { fitted.paint.dispose(); fitted.carbon.dispose(); }
}


// The Varis part called "wing" is three welded components: one complete
// hatch with integral lip, plus two widened quarter panels. Only the central
// hatch is eligible for this *offline* fit. Never graft the quarter panels,
// or claim the lip is a separate interchangeable bolt-on spoiler.
const FACTORY_HATCH = ['boot_ok001_2',1935,7293,0xd083e715];
const VARIS_HATCH = ['varis_BWing6b_Paint_Geo_lodA_Wing6b_Paint_Geo_lodA_Toy_79cb8af',3220,16290,0x3eb68a6d];

function weldedComponents(part) {
  const parents=part.points.map((_,i)=>i), keys=new Map();
  const root=i=>{ while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i; };
  const join=(a,b)=>{a=root(a);b=root(b);if(a!==b)parents[b]=a;};
  for(let i=0;i<part.points.length;i++){
    const key=part.points[i].toArray().map(n=>Math.round(n*10000)).join(',');
    if(keys.has(key))join(i,keys.get(key));else keys.set(key,i);
  }
  for(let i=0;i<part.indices.length;i+=3){
    join(part.indices[i],part.indices[i+1]);join(part.indices[i],part.indices[i+2]);
  }
  const groups=new Map();
  for(let i=0;i<part.indices.length;i+=3){
    const a=part.indices[i],key=root(a);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(a,part.indices[i+1],part.indices[i+2]);
  }
  return [...groups.values()].map(indices=>{
    const vertices=[...new Set(indices)], bounds=new Box3();
    for(const i of vertices)bounds.expandByPoint(part.points[i]);
    return {points:part.points,indices,bounds,vertices};
  });
}

function ringSection(g,z) {
  const hits=[];
  for(let i=0;i<g.indices.length;i+=3)for(let e=0;e<3;e++){
    const a=g.points[g.indices[i+e]],b=g.points[g.indices[i+(e+1)%3]];
    if(a.z===b.z||z<Math.min(a.z,b.z)||z>Math.max(a.z,b.z))continue;
    hits.push(a.clone().lerp(b,(z-a.z)/(b.z-a.z)));
  }
  if(!hits.length)throw new Error('Missing hatch cross-section');
  const low=Math.min(...hits.map(p=>p.x)),high=Math.max(...hits.map(p=>p.x)),center=(low+high)*.5;
  const left=hits.filter(p=>p.x<center),right=hits.filter(p=>p.x>=center);
  if(!left.length||!right.length)throw new Error('Missing hatch side');
  const il=Math.max(...left.map(p=>p.x)),ir=Math.min(...right.map(p=>p.x));
  return {outer:[low,high],inner:[il,ir],y:[
    Math.max(...left.filter(p=>p.x>=il-.002).map(p=>p.y)),
    Math.max(...right.filter(p=>p.x<=ir+.002).map(p=>p.y)),
  ]};
}
const openRing=s=>s.inner[1]-s.inner[0]>.25;

function compactHatch(part,component,mapper,scale) {
  const source=part.mesh.geometry;
  if(part.mesh.isSkinnedMesh||source.attributes.tangent||source.attributes.uv1||
      Object.values(source.morphAttributes).some(a=>a.length)) throw new Error('Unsupported hatch donor attributes');
  const baked=source.clone().applyMatrix4(part.matrix);
  try {
    const {position,normal,uv}=baked.attributes, mapping=new Map(), p=[],n=[],u=[];
    const point=new Vector3(),norm=new Vector3();
    for(const i of component.vertices){
      mapping.set(i,mapping.size);
      const v=mapper(point.fromBufferAttribute(position,i));
      norm.fromBufferAttribute(normal,i).divide(scale).normalize();
      if(!finite(v)||!finite(norm))throw new Error('Non-finite hatch fit');
      p.push(...v.toArray());n.push(...norm.toArray());u.push(uv.getX(i),uv.getY(i));
    }
    const geo=new BufferGeometry();
    geo.setAttribute('position',new Float32BufferAttribute(p,3));
    geo.setAttribute('normal',new Float32BufferAttribute(n,3));
    geo.setAttribute('uv',new Float32BufferAttribute(u,2));
    geo.setIndex(component.indices.map(i=>mapping.get(i)));
    geo.computeBoundingBox();geo.computeBoundingSphere();
    return geo;
  } finally { baked.dispose(); }
}

/** Fit the central hatch against the stock window FRAME. This does not
 * certify actual glass contact, the tail panel, rear lamps, seals, opening
 * motion, or material appearance. No factory part is hidden or changed. */
export function fitSupra98VarisHatch(factoryScene,donorScene) {
  const factory=extract(factoryScene,FACTORY_HATCH),donor=extract(donorScene,VARIS_HATCH);
  const a=weldedComponents(factory),b=weldedComponents(donor);
  const stock=a.filter(g=>g.vertices.length===818&&g.indices.length===1034*3);
  const center=b.filter(g=>g.vertices.length===1389&&g.indices.length===2286*3);
  if(stock.length!==1||center.length!==1||b.length!==3||
     b.filter(g=>g.indices.length===1572*3).length!==2)
    throw new Error('Hatch or quarter-panel topology changed');
  const A=stock[0],B=center[0],sizeA=A.bounds.getSize(new Vector3()),sizeB=B.bounds.getSize(new Vector3());
  const cA=A.bounds.getCenter(new Vector3()),cB=B.bounds.getCenter(new Vector3());
  const sx=sizeA.x/sizeB.x,sz=sizeA.z/sizeB.z;
  if(!Number.isFinite(sx+sz)||sx<.75||sx>.86||sz<.75||sz>.86) throw new Error('Hatch source extent changed');
  const map=(p,dy=0)=>new Vector3((p.x-cB.x)*sx+cA.x,p.y*sx+dy,(p.z-cB.z)*sz+cA.z);
  const mapped={points:B.points.map(p=>map(p)),indices:B.indices};
  // Fit a single vertical datum from the inner window-frame edges only.
  // The rear lip deliberately differs from the stock tail: don't flatten it.
  const offsets=[];
  for(let i=0;i<21;i++){
    const z=zAt(A,.25+.64*i/20),one=ringSection(A,z),two=ringSection(mapped,z);
    if(openRing(one)&&openRing(two)) for(let j=0;j<2;j++) offsets.push(one.y[j]-two.y[j]);
  }
  if(offsets.length<30)throw new Error('Insufficient common window opening');
  offsets.sort((a,b)=>a-b);
  const dy=offsets[Math.floor(offsets.length/2)];
  if(!Number.isFinite(dy)||Math.abs(dy)>.1)throw new Error('Hatch vertical datum changed');
  const geometry=compactHatch(donor,B,p=>map(p,dy),new Vector3(sx,sx,sz));
  try {
    // Audit the actual transformed triangles, not the training sections.
    const f=meshData(geometry,'hatch');
    const errors=[];let apertureSamples=0,openingMismatch=0;
    for(let i=0;i<99;i++){
      const z=zAt(A,(i+.63)/100),one=ringSection(A,z),two=ringSection(f,z);
      if(openRing(one)!==openRing(two))openingMismatch++;
      if(!openRing(one)||!openRing(two))continue;
      apertureSamples++;
      for(let j=0;j<2;j++)errors.push([(one.inner[j]-two.inner[j])*PHYSICAL_MM,(one.y[j]-two.y[j])*PHYSICAL_MM]);
    }
    const rms=k=>Math.sqrt(errors.reduce((sum,row)=>sum+row[k]**2,0)/errors.length);
    const max=k=>Math.max(...errors.map(row=>Math.abs(row[k])));
    const audit={apertureSamples,openingMismatch,innerWidthRmsMm:rms(0),innerHeightRmsMm:rms(1),
      maxInnerWidthMm:max(0),maxInnerHeightMm:max(1),excludedQuarterTriangles:2*1572};
    if(apertureSamples<50||openingMismatch>2||audit.innerWidthRmsMm>3||audit.innerHeightRmsMm>3||
      audit.maxInnerWidthMm>15||audit.maxInnerHeightMm>7)throw new Error('Hatch window-frame aperture differs');
    return {geometry,audit,sourceVertices:[...B.vertices],status:'candidate-window-frame-only'};
  } catch(error){geometry.dispose();throw error;}
}


// Optional shallower insert, never an implicit replacement of the unmodified
// Varis geometry. A continuous piecewise-affine compression is injective
// because its vertical derivative stays positive. Split the original
// triangles at the plane *before* transforming them, rather than clamping
// vertices independently (which can create folded/crossing triangles).
const SHALLOW_COMPRESSION=.02;
const RIM_PROTECT_MM=5;
function shallowPlane(stock,paint,carbon) {
  const skin=stock.mesh.geometry.clone().applyMatrix4(stock.matrix);
  try {
    const stockBVH=new MeshBVH(skin,{indirect:true}),paintBVH=new MeshBVH(paint,{indirect:true});
    const ray=new Ray(new Vector3(),new Vector3(0,-1,0));
    const pos=carbon.attributes.position,rows=[];
    for(let i=0;i<pos.count;i++){
      const p=new Vector3().fromBufferAttribute(pos,i);
      ray.origin.set(p.x,stock.bounds.max.y+1,p.z);
      const surface=stockBVH.raycastFirst(ray,DoubleSide)?.point.y;
      const rim=paintBVH.closestPointToPoint(p)?.distance*PHYSICAL_MM<=RIM_PROTECT_MM;
      if(!Number.isFinite(surface))throw new Error('Cannot locate factory hood envelope');
      rows.push({p,surface,rim});
    }
    const meanZ=rows.reduce((sum,r)=>sum+r.p.z,0)/rows.length;
    const baseOffset=b=>Math.min(...rows.map(r=>Math.min(r.surface-.003,r.rim?r.p.y-.001:Infinity)-b*r.p.z));
    const score=b=>baseOffset(b)+b*meanZ;
    // Optimize the highest longitudinal plane below the factory upper
    // envelope without touching the donor's measured paint-rim vertices.
    let left=-.6,right=.2;
    for(let i=0;i<70;i++){
      const a=(2*left+right)/3,b=(left+2*right)/3;
      if(score(a)<score(b))left=a;else right=b;
    }
    const pitch=(left+right)/2;
    // Allow at most 2 mm source-local above the factory *surface* at the
    // sampled points, retaining a margin below every protected donor rim.
    // The 5 mm plane allowance is separately gated by the real sweep.
    const offset=Math.min(baseOffset(pitch)+.005,
      ...rows.map(r=>Math.min(r.surface+.002,r.rim?r.p.y-.001:Infinity)-pitch*r.p.z));
    const depth=r=>r.p.y-offset-pitch*r.p.z;
    if(rows.some(r=>r.rim&&depth(r)<0))throw new Error('Shallow insert would move the paint seal');
    return {offset,pitch,rows,rimVertices:rows.filter(r=>r.rim).length,
      relievedVertices:rows.filter(r=>depth(r)<0).length,
      maxLiftMm:Math.max(...rows.map(r=>Math.max(0,-depth(r)*(1-SHALLOW_COMPRESSION)*PHYSICAL_MM)))};
  } finally {skin.dispose();}
}

function splitCarbon(source,plane) {
  const {position,normal,uv}=source.attributes;
  const vertex=i=>({p:new Vector3().fromBufferAttribute(position,i),n:new Vector3().fromBufferAttribute(normal,i),
    uv:[uv.getX(i),uv.getY(i)]});
  const d=v=>v.p.y-plane.offset-plane.pitch*v.p.z;
  const lerp=(a,b)=>{
    const t=d(a)/(d(a)-d(b));
    return {p:a.p.clone().lerp(b.p,t),n:a.n.clone().lerp(b.n,t).normalize(),
      uv:a.uv.map((x,i)=>x+(b.uv[i]-x)*t)};
  };
  const clip=(poly,lower)=>{
    const result=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length];
      const ai=lower?d(a)<=0:d(a)>=0,bi=lower?d(b)<=0:d(b)>=0;
      if(ai)result.push(a);
      if(ai!==bi)result.push(lerp(a,b));
    }
    return result;
  };
  const p=[],n=[],u=[],indices=[];
  function push(v,lower) {
    const pos=v.p.clone(),normal=v.n.clone();
    if(lower){
      pos.y=plane.offset+plane.pitch*pos.z+SHALLOW_COMPRESSION*d(v);
      // Inverse transpose of the exact affine lower-half transform;
      // independently split UV and normal values rather than recalc seams.
      const ny=normal.y/SHALLOW_COMPRESSION;
      normal.set(normal.x,ny,normal.z-(1-SHALLOW_COMPRESSION)*plane.pitch*ny).normalize();
    }
    if(!finite(pos)||!finite(normal))throw new Error('Non-finite shallow carbon geometry');
    p.push(...pos.toArray());n.push(...normal.toArray());u.push(...v.uv);
    return p.length/3-1;
  }
  for(let i=0;i<source.index.count;i+=3){
    const tri=[0,1,2].map(k=>vertex(source.index.getX(i+k)));
    for(const lower of [false,true]){
      const poly=clip(tri,lower);
      for(let k=1;k<poly.length-1;k++){
        const [a,b,c]=[poly[0],poly[k],poly[k+1]];
        // A vertex exactly on the split can repeat; omit only zero-area
        // clipping slivers, never delete an intact original triangle.
        if(b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p)).lengthSq()<1e-18)continue;
        indices.push(...[a,b,c].map(v=>push(v,lower)));
      }
    }
  }
  const geometry=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(p,3))
    .setAttribute('normal',new Float32BufferAttribute(n,3)).setAttribute('uv',new Float32BufferAttribute(u,2))
    .setIndex(indices);
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  const data=meshData(geometry,'shallow carbon');
  for(let i=0;i<data.indices.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>data.points[data.indices[i+k]]);
    if(b.clone().sub(a).cross(c.clone().sub(a)).length()<1e-10){
      geometry.dispose();throw new Error('Collapsed shallow carbon triangle');
    }
  }
  return geometry;
}

function surfaceCrossings(a,b,self=false) {
  const tree=new MeshBVH(b.geometry,{indirect:true}),tr=new ExtendedTriangle(),segment=new Line3(),bounds=new Box3();
  const welded=p=>p.toArray().map(n=>Math.round(n*10000)).join(',');
  const aw=self?a.points.map(welded):[],bw=self?b.points.map(welded):[];
  let crossings=0,maxSegmentMm=0;
  for(let i=0;i<a.indices.length;i+=3){
    const ai=[a.indices[i],a.indices[i+1],a.indices[i+2]];
    tr.a.copy(a.points[ai[0]]);tr.b.copy(a.points[ai[1]]);tr.c.copy(a.points[ai[2]]);
    tr.needsUpdate=true;bounds.setFromPoints([tr.a,tr.b,tr.c]);
    tree.shapecast({intersectsBounds:box=>box.intersectsBox(bounds),intersectsTriangle:(other,index)=>{
      if(self){
        if(index*3<=i)return false;
        const bi=[b.indices[3*index],b.indices[3*index+1],b.indices[3*index+2]];
        if(ai.some(x=>bi.some(y=>aw[x]===bw[y])))return false;
      }
      segment.start.set(0,0,0);segment.end.set(0,0,0);
      if(tr.intersectsTriangle(other,segment,true)){
        const mm=segment.distance()*PHYSICAL_MM;
        if(mm>CONTACT_MM){crossings++;maxSegmentMm=Math.max(maxSegmentMm,mm);}
      }
      return false;
    }});
  }
  return {crossings,maxSegmentMm};
}

/** Explicit shallower carbon candidate. Retains the painted hood and
 * protected rim, splits and compresses recessed donor surfaces, validates
 * the full sampled hinge sweep and checks for new internal/paint crossings.
 * No runtime installation; texture, continuous clearance and device/garage
 * evidence are still required. */
export function fitSupra98VarisShallowHood(factoryScene,donorScene) {
  const stock=extract(factoryScene,STOCK),fitted=fitSupra98VarisHood(factoryScene,donorScene);
  let shallow,returned=false;
  try {
    const plane=shallowPlane(stock,fitted.paint,fitted.carbon);
    if(!plane.rimVertices||!plane.relievedVertices)throw new Error('Shallow hood lacks measured relief or rim');
    shallow=splitCarbon(fitted.carbon,plane);
    const original=meshData(fitted.carbon,'original carbon'),candidate=meshData(shallow,'shallow carbon');
    const paint=meshData(fitted.paint,'paint');
    const before=surfaceCrossings(original,original,true),after=surfaceCrossings(candidate,candidate,true);
    const priorPaint=surfaceCrossings(original,paint),nextPaint=surfaceCrossings(candidate,paint);
    if(after.crossings>before.crossings||after.maxSegmentMm>before.maxSegmentMm+.01||
       nextPaint.crossings>priorPaint.crossings||nextPaint.maxSegmentMm>priorPaint.maxSegmentMm+.01)
      throw new Error('Shallow insert creates new internal or paint crossings');
    const clearance=sweepFittedHood(factoryScene,{paint:fitted.paint,carbon:shallow});
    if(clearance.status!=='sampled-clear')throw new Error('Shallow insert does not clear factory sampled sweep');
    returned=true;
    return {paint:fitted.paint,carbon:shallow,perimeter:fitted.audit,clearance,status:'shallow-candidate-sampled-clear',
      relief:{rimVertices:plane.rimVertices,relievedVertices:plane.relievedVertices,maxLiftMm:plane.maxLiftMm,
        sourceTriangles:fitted.carbon.index.count/3,outputTriangles:shallow.index.count/3,
        originalSelfCrossings:before.crossings,shallowSelfCrossings:after.crossings,
        originalPaintCrossings:priorPaint.crossings,shallowPaintCrossings:nextPaint.crossings}};
  } finally {
    fitted.carbon.dispose();
    if(!returned){fitted.paint.dispose();shallow?.dispose();}
  }
}
