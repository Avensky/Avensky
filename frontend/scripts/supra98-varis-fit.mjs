import { Box3, Vector3 } from 'three';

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
