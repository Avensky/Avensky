// Source-only continuation of the upstream end of the lane-protected blend.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {protectedCutBlend, faceGradePct} from './i5-sr905-protected-cut-blend.mjs';
import {supportSampler, supportedChord} from './i5-sr905-receiver-fit.mjs';
import {area, intersection, triangles} from './i5-sr905-support-footprint.mjs';

const plan = ([x,,z]) => [x,z];
const mix = (a,b,t) => a.map((v,i) => v+t*(b[i]-v));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

// Each polygon has already been clipped to one affine face of each ribbon.
// The zero of their height difference is therefore a straight segment.
function equalHeightEdge(polygon, difference) {
  const hits = [];
  function add(point) {
    if (!hits.some(([x,z])=>Math.hypot(x-point[0],z-point[1])<1e-8)) hits.push(point);
  }
  let a = polygon.at(-1), before = difference(a);
  for (const b of polygon) {
    const after = difference(b);
    assert.ok(Number.isFinite(after), 'overlap leaves its source face');
    if (Math.abs(after)<1e-10) add(b);
    if (before*after<0) add(mix(a,b,before/(before-after)));
    a = b;
    before = after;
  }
  assert.ok(hits.length<=2, 'coincident source faces need explicit ownership');
  return hits.length===2 ? hits : null;
}

// Both curves are affine between terrain triangle crossings. Check every break.
function edgeError(object,a,b) {
  const point = ([x,,z]) => ({x,z});
  const breaks = supportedChord(object,{start:point(a),end:point(b)});
  const length = Math.hypot(b[0]-a[0],b[2]-a[2]);
  return Math.max(...breaks.map(({x,y,z})=>{
    const t = Math.hypot(x-a[0],z-a[2])/length;
    return Math.abs(y-(a[1]+t*(b[1]-a[1])));
  }));
}

// Move the low end along the same plan heading. The old low-end height gives
// a bounded trial distance; solve again on each actual freeway triangle.
function downstreamSection(high,low,limitPct,freeway,westY,rampY) {
  const span = Math.hypot(low[0]-high[0],low[2]-high[2]);
  const rise = high[1]-low[1], slope = limitPct/100;
  const trialRun = rise/slope;
  assert.ok(span>0 && trialRun>span);
  const point = run => ({x:high[0]+run*(low[0]-high[0])/span,
    z:high[2]+run*(low[2]-high[2])/span});
  const breaks = supportedChord(freeway,{start:point(span),end:point(trialRun)});
  const residual = p => high[1]-p.y-slope*Math.hypot(p.x-high[0],p.z-high[2]);
  for (let i=1;i<breaks.length;i++) {
    const a=breaks[i-1], b=breaks[i], before=residual(a), after=residual(b);
    if (before<=0 || after>0) continue;
    const xyz = mix([a.x,a.y,a.z],[b.x,b.y,b.z],before/(before-after));
    const run = Math.hypot(xyz[0]-high[0],xyz[2]-high[2]);
    return {high,originalLow:low,relocatedLow:xyz,originalRunM:span,originalGradePct:100*rise/span,
      limitPct,runM:run,extensionM:run-span,westAtTie:Number.isFinite(westY(plan(xyz))),
      rampAtTie:Number.isFinite(rampY(plan(xyz)))};
  }
  throw new Error('No grade-limited freeway tie within this trial section');
}

// The trial chord follows the edge of the I-5 pavement. Put the test width
// inward from that edge and intersect both section lines with the protected
// SR-905 boundary. The extra downstream run is a disposable design parameter.
function downstreamStrip(trial, west, freeway, ramp, lane, parentFaces) {
  const {high, relocatedLow, runM} = trial;
  const ux = (relocatedLow[0]-high[0])/runM, uz = (relocatedLow[2]-high[2])/runM;
  const lx = lane.end.x-lane.start.x, lz = lane.end.z-lane.start.z;
  const across = -lx*uz+lz*ux;
  assert.ok(Math.abs(across)>1e-6, 'section parallel to protected edge');
  const widthM = 1.6, extraRunM = 4;
  const westY = supportSampler(west), freewayY = supportSampler(freeway);
  function station(offset) {
    const alongLane = offset/across;
    const hi = [high[0]+alongLane*lx, high[2]+alongLane*lz];
    const lo = [relocatedLow[0]+extraRunM*ux-offset*uz,
      relocatedLow[2]+extraRunM*uz+offset*ux];
    const startY = westY(hi), endY = freewayY(lo);
    assert.ok(Number.isFinite(startY) && Number.isFinite(endY), "strip endpoint leaves named pavement");
    return [[hi[0],startY,hi[1]], [lo[0],endY,lo[1]]];
  }
  const [a,b] = station(0), [d,c] = station(widthM);
  const faces = [[a,d,b],[b,d,c]];
  const boundaryErrorsM = {west:edgeError(west,a,d), freeway:edgeError(freeway,b,c)};
  const overlaps = footprints => faces.reduce((sum,face)=>sum+footprints.reduce((n,foot)=>
    n+area(intersection(face.map(plan),foot)),0),0);
  return {fixtureId:'south-bay-i5-sr905-inboard-strip-v1',widthM,extraRunM,faces,
    faceGradesPct:faces.map(faceGradePct),boundaryErrorsM,
    rampOverlapM2:overlaps(triangles(ramp)),parentOverlapM2:overlaps(parentFaces.map(f=>f.map(plan))),
    geometrySha256:hash(JSON.stringify(faces))};
}

export function upstreamReturn(revision) {
  const parent = protectedCutBlend(revision);
  const read = path => execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],
    {maxBuffer:32*1024*1024});
  const nav = read('navigation/binational_practice.json');
  const collision = read('blocks/binational_practice_colliders.json');
  assert.equal(hash(collision),parent.collisionSha256);
  const lanes = JSON.parse(nav).lanes;
  const objects = JSON.parse(collision).authored_layout.objects;
  const lane = lanes[parent.protectedLaneId], find = id => objects.find(o => o.id === id);
  const [from,to] = parent.sourceAdjacency;
  assert.ok(lanes[from].next.includes(to));
  const west = find(lane.road), freeway = find(lanes[from].road), ramp = find(lanes[to].road);
  const westY = supportSampler(west), freewayY = supportSampler(freeway);
  const difference = p => westY(p)-freewayY(p);
  const dx = lane.end.x-lane.start.x, dz = lane.end.z-lane.start.z, length = Math.hypot(dx,dz);
  const ux = dx/length, uz = dz/length;
  const station = ([x,z]) => (x-lane.start.x)*ux+(z-lane.start.z)*uz;
  const lateral = ([x,z]) => -(x-lane.start.x)*uz+(z-lane.start.z)*ux;
  const vertices = parent.triangles.flat().sort((a,b) => station(plan(a))-station(plan(b)));
  const protectedSide = p => Math.abs(lateral(plan(p))-parent.protectedHalfWidthM)<1e-7;
  const a = vertices.find(protectedSide), b = vertices.find(p=>!protectedSide(p));
  assert.ok(parent.triangles.some(face=>face.includes(a)&&face.includes(b)), 'missing parent end');
  const high = vertices.findLast(protectedSide), low = vertices.findLast(p=>!protectedSide(p));
  const coincides = (p,q) => Math.hypot(...p.map((v,i)=>v-q[i]))<1e-7;
  assert.equal(parent.triangles.filter(face=>face.some(p=>coincides(p,high)) &&
    face.some(p=>coincides(p,low))).length,1,'downstream section must be a perimeter edge');
  const downstreamTrial = downstreamSection(high,low,parent.trialGradeLimitPct,freeway,westY,supportSampler(ramp));
  const strip = downstreamStrip(downstreamTrial,west,freeway,ramp,lane,parent.triangles);
  const width = lateral(plan(b))-lateral(plan(a));
  assert.ok(width>0);
  const fraction = p => (lateral(p)-lateral(plan(a)))/width;
  const returnRun = p => station(mix(plan(a),plan(b),fraction(p)))-station(p);
  const back = p => [p[0]-ux*station(p),p[1]-uz*station(p)];
  const domain = [plan(a),plan(b),back(plan(b)),back(plan(a))];
  const tieSegments = [];
  for (const westFace of triangles(west)) {
    const clipped = intersection(domain,westFace);
    if (area(clipped)<1e-9) continue;
    for (const freewayFace of triangles(freeway)) {
      const overlap = intersection(clipped,freewayFace);
      if (area(overlap)<1e-9) continue;
      const tie = equalHeightEdge(overlap,difference);
      if (tie) tieSegments.push(tie);
    }
  }
  assert.equal(tieSegments.length,1,'this pilot needs one continuous affine tie');
  const [inner,outer] = tieSegments[0].sort((p,q)=>fraction(p)-fraction(q));
  assert.ok(Math.abs(fraction(inner))<1e-7 && Math.abs(fraction(outer)-1)<1e-7);
  const lift = p => [p[0],westY(p),p[1]];
  const c = lift(outer), d = lift(inner);
  const candidates = [[[a,d,b],[b,d,c]],[[a,c,b],[a,d,c]]];
  const grades = candidates.map(mesh=>Math.max(...mesh.map(faceGradePct)));
  const surface = candidates[grades[0]<=grades[1] ? 0 : 1];
  const areaM2 = surface.reduce((sum,f)=>sum+area(f.map(plan)),0);
  function overlapM2(object) {
    const sourceFaces = triangles(object);
    return surface.reduce((sum,f)=>sum+sourceFaces.reduce((n,r)=>
      n+area(intersection(f.map(plan),r)),0),0);
  }
  for (const ribbon of [west,freeway]) assert.ok(Math.abs(areaM2-overlapM2(ribbon))<1e-7);
  const edgeErrorsM = {west:edgeError(west,a,d),freeway:edgeError(freeway,b,c),
    tieWest:edgeError(west,c,d),tieFreeway:edgeError(freeway,c,d)};
  return {fixtureId:'south-bay-i5-sr905-upstream-return-v1',sourceFixture:parent.fixtureId,
    revision,worldId:parent.worldId,navigationSha256:hash(nav),collisionSha256:hash(collision),
    sourceAdjacency:parent.sourceAdjacency,protectedLaneId:parent.protectedLaneId,
    parentEnd:[a,b],surface,tie:[c,d],downstreamTrial,downstreamStrip:strip,areaM2,edgeErrorsM,faceGradesPct:surface.map(faceGradePct),
    maxRunM:Math.max(returnRun(inner),returnRun(outer)),rampOverlapM2:overlapM2(ramp),
    geometrySha256:hash(JSON.stringify(surface)),status:'inactive-source-study'};
}
if(import.meta.main) console.log(JSON.stringify(upstreamReturn(process.argv[2]),null,2));
