import { landSurvey, terrainFaces } from "../src/worldBuilder/generation/landSurvey.ts";
import { crestIntrusion, pavementCrossings } from "../src/worldBuilder/roads/roadClearance.ts";
import { pathProfile, reviewGradeLimit } from "../src/worldBuilder/roads/regionalRoadNetwork.ts";

// A point sampler can step over a gap even when the GPS joins both ends.
// Compare the actual straight terminal edges of an equal-width two-arm apron.
function endRow(item, index) {
  const grid = item.terrain;
  if (!item.solid || grid?.columns !== 2 || grid.surface !== "firm" || grid.points.length < 4 || grid.points.length % 2)
    throw Error("Expected solid two-column pavement");
  const a = item.yaw*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
  return [0,1].map(side => {
    const [u,v,w] = grid.points.at(index*2 + side);
    const x = u*item.size[0], z = w*item.size[2];
    return [item.position[0]+x*c+z*s, item.position[1]+v*item.size[1], item.position[2]+z*c-x*s];
  });
}

export function rampEndSeam(apron, arms, movement) {
  if (!["merge","diverge"].includes(movement) || arms.length !== 2 ||
      new Set([apron,...arms].map(item => item.id)).size !== 3)
    throw Error("Expected a directed mouth with two distinct arms");
  if (apron.terrain?.traffic !== "apron" ||
      arms.some(arm => !["one-way","yield"].includes(arm.terrain?.traffic)))
    throw Error("Expected an apron and directed ribbons");
  const [a,b] = endRow(apron,-1);
  const dx = b[0]-a[0], dz = b[2]-a[2], span = Math.hypot(dx,dz);
  if (!(span > 0)) throw Error("Collapsed apron edge");
  const station = p => ((p[0]-a[0])*dx + (p[2]-a[2])*dz)/span;
  const normal = p => ((p[2]-a[2])*dx - (p[0]-a[0])*dz)/span;
  if (endRow(apron,-2).some(p => !(normal(p) < 0))) throw Error("Reversed apron");
  const merge = movement === "merge";
  const rows = arms.map(arm => {
    const row = endRow(arm,merge ? -1 : 0);
    if (merge) row.reverse();
    if (!(station(row[0]) < station(row[1])) ||
        endRow(arm,merge ? -2 : 1).some(p => !(normal(p) > 0)))
      throw Error("Reversed or folded arm " + arm.id);
    return row;
  }).sort((u,v) => station(u[0])-station(v[0]));

  // For straight edges the maximum separation occurs at an endpoint.
  const middle = a.map((v,i) => (v+b[i])/2);
  const residuals = rows.flat().map((p,i) => {
    const q = [a,middle,middle,b][i];
    return {plan:Math.hypot(p[0]-q[0],p[2]-q[2]), height:Math.abs(p[1]-q[1])};
  });
  const maxPlanM = Math.max(...residuals.map(r => r.plan));
  const maxStepM = Math.max(...residuals.map(r => r.height));
  if (!Number.isFinite(maxPlanM+maxStepM)) throw Error("Invalid pavement seam");
  return {maxPlanM, maxStepM};
}

// Review an individual continuation in travel order. The shared end row
// must already fit the apron. A gap must never become a fictitious grade.
export function rampJoinProfile(link, arm, movement, probe) {
  if (!["merge","diverge"].includes(movement) || !["motorway","motorway_link"].includes(link.kind) ||
      link.direction !== "one_way" || arm.terrain?.traffic !== "one-way" ||
      !Number.isSafeInteger(link.fromLevel) || link.fromLevel !== link.toLevel)
    throw Error("Expected a directed single-level mouth");
  const {wheelbaseM, groundClearanceM} = probe;
  if (![wheelbaseM,groundClearanceM].every(n => Number.isFinite(n) && n > 0))
    throw Error("Invalid axle probe");
  const extension = [];
  for (let i=0; i<arm.terrain.points.length/2; i++) {
    const [a,b] = endRow(arm,i);
    const center = a.map((v,k) => (v+b[k])/2);
    if (!center.every(Number.isFinite)) throw Error("Invalid arm centerline");
    extension.push(center);
  }
  const [before,after] = movement==="merge" ? [extension,link.path] : [link.path,extension];
  if (before.at(-1).some((v,i) => Math.abs(v-after[0][i]) > 1e-5))
    throw Error("Detached ramp centerline");
  if ([before,after].some(path => pathProfile(path).length < wheelbaseM))
    throw Error("Insufficient approach for axle review");
  const a = before.at(-2), b = before.at(-1), c = after[1];
  if (!((b[0]-a[0])*(c[0]-b[0]) + (b[2]-a[2])*(c[2]-b[2]) > 0))
    throw Error("Reversed continuation at ramp seam");
  const path = [...before,...after.slice(1)];
  const {maxGrade} = pathProfile(path);
  const grade = (a,b) => (b[1]-a[1])/Math.hypot(b[0]-a[0],b[2]-a[2]);
  const incoming = grade(before.at(-2),before.at(-1));
  const outgoing = grade(after[0],after[1]);
  const crest = crestIntrusion(path,wheelbaseM);
  return {incoming,outgoing,maxGrade,steep:maxGrade>reviewGradeLimit(link.kind)+1e-5,
    crest,marginM:groundClearanceM-crest.intrusionM};
}

// Offline comparison only. Keep the GPS steering arc in plan, splitting
// each chord at its physical triangle edges before assigning elevations.
// Never project onto the highest road in a stacked layout.
export function projectRampTurn(apron, arms, movement, armId, path) {
  const {maxPlanM,maxStepM} = rampEndSeam(apron,arms,movement);
  if (maxPlanM>1e-5 || maxStepM>1e-5) throw Error("Detached pavement seam");
  const arm = arms.find(a=>a.id===armId);
  if (!arm || path.length<2) throw Error("Missing turn or arm");
  return projectOnPavement([apron,arm],path);
}

// Both narrow-end movements ride the same physical apron. Navigation
// ribbons, the outer arms and overlapping decks cannot supply its height.
export function projectRampFork(apron, path) {
  if (apron.terrain?.traffic!=="apron" || !apron.solid || path.length<2)
    throw Error("Missing fork pavement or steering arc");
  return projectOnPavement([apron],path);
}

// A continuation can cross a triangle diagonal before reaching its
// terminal lane end. Keep its projection independent of the apron.
export function projectRampArm(arm, lane) {
  if (lane.road!==arm.id || !arm.solid || !["one-way","yield"].includes(arm.terrain?.traffic))
    throw Error("Unbound ramp arm");
  return projectOnPavement([arm],[lane.start,lane.end]);
}

// Membership in the pavement footprint can only change at a face edge.
function faceCuts(faces, a, dx, dz) {
  const cuts = [0,1];
  for (const face of faces) for (let k=0;k<3;k++) {
    const [x,,z] = face[k], [u,,v] = face[(k+1)%3];
    const ex = u-x, ez = v-z, det = dx*ez-dz*ex;
    if (Math.abs(det)<1e-12) continue;
    const t = ((x-a.x)*ez-(z-a.z)*ex)/det;
    const s = ((x-a.x)*dz-(z-a.z)*dx)/det;
    if (t>0 && t<1 && s>=-1e-9 && s<=1+1e-9) cuts.push(t);
  }
  return cuts.sort((x,y)=>x-y);
}

// Match screenTracks on each chord. Join successive offsets by a straight
// segment at each heading change so an unsupported corner cannot disappear.
// Reuse the same physical owners as the centerline projection. Only a
// wide-end turn can span two owners, never its sibling or another deck.
export function trackReview(owners) {
  const heights = owners.map(owner=>({id:owner.id,height:landSurvey([owner])}));
  const faces = [...terrainFaces(owners)];
  const tracks = {intervals:0,gaps:[],steps:[],maxOverlapM:0,maxStepM:0};
  const previousHeight = new Map();
  function check(a,b,lateral) {
    const dx=b.x-a.x, dz=b.z-a.z, length=Math.hypot(dx,dz);
    if (length<1e-6) return;
    const at = t => ({x:a.x+t*dx,z:a.z+t*dz});
    let start=0;
    for (const end of faceCuts(faces,a,dx,dz)) {
      const lengthM=(end-start)*length;
      if (lengthM<1e-6) continue;
      const mid=at((start+end)/2);
      tracks.intervals++;
      // With non-folded ribbons the active faces are fixed between cuts.
      // Select by interior support, then evaluate both one-sided limits.
      // Sampling every owner at the boundary would hide a vertical step.
      const active=heights.filter(({height})=>Number.isFinite(height(mid.x,mid.z)));
      if (!active.length) {
        tracks.gaps.push({lateral,from:at(start),to:at(end),lengthM});
        previousHeight.delete(lateral);
      } else {
        const top = ({x,z}) => {
          const ys=active.map(({height})=>height(x,z));
          if (!ys.every(Number.isFinite)) throw Error("Invalid track interval endpoint");
          const high=Math.max(...ys);
          tracks.maxOverlapM=Math.max(tracks.maxOverlapM,high-Math.min(...ys));
          return {id:active[ys.indexOf(high)].id,y:high};
        };
        // Keep probes inside the adjoining intervals, even on short corner sweeps.
        const inset=Math.min(.01/length,(end-start)/2);
        const side=(t,dt)=>({...top(at(t)),probe:at(t+dt)});
        const first=side(start,inset), last=side(end,-inset);
        const prior=previousHeight.get(lateral);
        if (prior) {
          const riseM=first.y-prior.y;
          tracks.maxStepM=Math.max(tracks.maxStepM,Math.abs(riseM));
          if (Math.abs(riseM)>1e-5)
            tracks.steps.push({...at(start),lateral,riseM,before:prior,after:first});
        }
        previousHeight.set(lateral,last);
      }
      start=end;
    }
  }
  return {check,tracks};
}

const trackOffsets = [-.85,.85];
function offsetChord(a,b,lateral) {
  const dx=b.x-a.x, dz=b.z-a.z, length=Math.hypot(dx,dz);
  if (!Number.isFinite(length) || length<1e-6) throw Error("Invalid track chord");
  const scale=lateral/length;
  const offset = p => ({x:p.x-dz*scale,z:p.z+dx*scale});
  return [offset(a),offset(b)];
}

export function reviewRampRun(owners, points) {
  const {check,tracks}=trackReview(owners);
  for (const lateral of trackOffsets) {
    let previous;
    for (let i=1; i<points.length; i++) {
      const [from,to]=offsetChord(points[i-1],points[i],lateral);
      if (previous) check(previous,from,lateral);
      check(from,to,lateral);
      previous=to;
    }
  }
  return {points,colliderIds:owners.map(item=>item.id),tracks};
}

// At a trimmed lane endpoint, only the shared surface owns the change
// in track heading. Do not borrow the other end of the two-owner turn.
export function reviewRampJoin(owner, incoming, outgoing) {
  const shared=incoming.colliderIds.filter(id=>outgoing.colliderIds.includes(id));
  if (shared.length!==1 || shared[0]!==owner.id) throw Error("Ambiguous track join owner");
  const [a,b]=incoming.points.slice(-2), [c,d]=outgoing.points;
  if (!b || !d || !(Math.hypot(b.x-c.x,b.y-c.y,b.z-c.z)<=1e-5))
    throw Error("Disconnected ramp runs");
  const {check,tracks}=trackReview([owner]);
  for (const lateral of trackOffsets) {
    const [,from]=offsetChord(a,b,lateral), [to]=offsetChord(c,d,lateral);
    check(from,to,lateral);
  }
  return {colliderId:owner.id,tracks};
}

function projectOnPavement(surfaces, path) {
  const height = landSurvey(surfaces), faces = [...terrainFaces(surfaces)];
  const projected = [];
  for (let i=1; i<path.length; i++) {
    const a = path[i-1], b = path[i], dx = b.x-a.x, dz = b.z-a.z;
    const length = Math.hypot(dx,dz);
    if (!Number.isFinite(length) || length<1e-6) throw Error("Invalid turn chord");
    const cuts = faceCuts(faces,a,dx,dz);
    const point = t => {
      const x=a.x+t*dx, z=a.z+t*dz, y=height(x,z);
      if (!Number.isFinite(y)) throw Error("Unsupported turn interval");
      return {x,y,z};
    };
    if (i===1) projected.push(point(0));
    let previous=0;
    for (const t of cuts) {
      if ((t-previous)*length<1e-6 || (t!==1 && (1-t)*length<1e-6)) continue;
      point((t+previous)/2);
      projected.push(point(t));
      previous=t;
    }
  }
  for (const index of [0,-1]) {
    const delta = projected.at(index).y-path.at(index).y;
    if (!Number.isFinite(delta) || Math.abs(delta)>1e-5) throw Error("Turn endpoint on a different deck");
  }
  return projected;
}

// Resolve a directed wide-end GPS pair before sampling any heights. Each
// continuation explicitly binds a DistrictLink to its outer terrain ribbon.
// The whole apron is shared, but closing one lane leaves its sibling open.
export function projectOpenRampTurn(mouths, {from, to, level, closed}, path) {
  if (!Number.isSafeInteger(level) || typeof closed?.has !== "function")
    throw Error("Explicit level and closure set required");
  const identities = new Set();
  let selected;
  for (const {pavement, continuations} of mouths) {
    if (continuations.length !== 2) throw Error("Expected two ramp continuations");
    const links = continuations.map(c => c.link);
    const arms = continuations.map(c => c.arm);
    for (const {id} of [pavement,...links,...arms]) {
      if (!id || identities.has(id)) throw Error("Missing or duplicate ramp identity");
      identities.add(id);
    }
    const branch = links.find(l => l.taperBeside);
    if (!branch) throw Error("Missing taper binding");
    pavementCrossings(links); // Shared contract checks plane, direction, width and levels.
    const main = links.find(l => l.id === branch.taperBeside);
    const merge = branch.to === main.to;
    for (const {link,arm} of continuations) {
      const [a,b] = endRow(arm,merge ? -1 : 0);
      const seam = link.path.at(merge ? 0 : -1);
      if (!a.every((v,i) => Math.abs((v+b[i])/2-seam[i]) <= 1e-5))
        throw Error("Arm does not meet its bound link");
      if (from !== (merge ? arm.id : link.id) || to !== (merge ? link.id : arm.id)) continue;
      if (link.fromLevel !== level || link.toLevel !== level) throw Error("Wrong ramp level");
      if ([from,to,pavement.id].some(id => closed.has(id))) throw Error("Closed ramp turn");
      selected = {pavement, arms, movement:merge ? "merge" : "diverge", arm};
    }
  }
  if (!selected) throw Error("No directed ramp connection");
  const {pavement, arms, movement, arm} = selected;
  const points = projectRampTurn(pavement,arms,movement,arm.id,path);
  const owners = [pavement,arm];
  if (movement === "merge") owners.reverse();
  for (const [i,item] of owners.entries()) {
    const p = points.at(i ? -1 : 0);
    if (!Number.isFinite(landSurvey([item])(p.x,p.z))) throw Error("Reversed ramp path");
  }
  return reviewRampRun(owners,points);
}

// Offline only, for two explicitly bound, non-folded ribbons on the same
// junction level. GPS supplies plan and travel order, never deck heights.
// The upper envelope can change owner INSIDE a pair of overlapping faces.
function projectConnector(owners, points) {
  if (owners.length!==2 || owners[0].id===owners[1].id)
    throw Error("Expected two distinct connector pavements");
  return projectBoundPath(owners,points);
}

function projectBoundPath(owners,points,planOnly=false) {
  if (owners.some(o=>!o.id || !o.solid || o.piece!=="terrain-grid" ||
        o.terrain?.columns!==2 || o.terrain.surface!=="firm" || o.terrain.traffic!=="two-way"))
    throw Error("Expected two distinct connector pavements or one bound shared pavement");
  if (points.length<2 || points.some(p=>!(planOnly ? [p.x,p.z] : [p.x,p.y,p.z]).every(Number.isFinite)))
    throw Error("Invalid connector path");
  const faces = [...terrainFaces(owners)];
  const surveys = owners.map(o=>landSurvey([o]));
  const path = [], spans = [], steps = [];
  let station = 0;
  for (let i=1; i<points.length; i++) {
    const a=points[i-1], b=points[i], dx=b.x-a.x, dz=b.z-a.z;
    const length=Math.hypot(dx,dz);
    if (!(length>=.001)) throw Error("Collapsed connector chord");
    const pos = (t,y)=>[a.x+t*dx,y,a.z+t*dz];
    const height = (survey,t)=>survey(a.x+t*dx,a.z+t*dz);
    let start=0;
    for (const end of faceCuts(faces,a,dx,dz)) {
      if ((end-start)*length<1e-6 || (end<1 && (1-end)*length<1e-6)) continue;
      // Interior membership determines the one-sided limits. Querying all
      // owners at a shared edge could turn a vertical step into a slope.
      const lines=[];
      for (const [j,survey] of surveys.entries()) {
        if (!Number.isFinite(height(survey,(start+end)/2))) continue;
        const y0=height(survey,start), y1=height(survey,end);
        if (![y0,y1].every(Number.isFinite)) throw Error("Invalid connector edge");
        lines.push({id:owners[j].id,y0,y1});
      }
      if (!lines.length) throw Error("Unsupported connector interval");
      if (lines.length>2) throw Error("Ambiguous triple pavement overlap");
      const [u,v]=lines;
      const cuts=[1];
      if (v) {
        const d0=u.y0-v.y0, d1=u.y1-v.y1;
        if (d0*d1<0) {
          const cross=d0/(d0-d1);
          if (Math.min(cross,1-cross)*(end-start)*length>=1e-6) cuts.unshift(cross);
        }
      }
      let lo=0;
      for (const hi of cuts) {
        const y=(line,t)=>line.y0+(line.y1-line.y0)*t;
        const mid=(lo+hi)/2;
        const top=v && y(v,mid)>y(u,mid) ? v : u;
        const at=t=>pos(start+t*(end-start),y(top,t));
        const first=at(lo), last=at(hi);
        if (!path.length) path.push(first);
        const prev=path.at(-1);
        const riseM=first[1]-prev[1];
        if (Math.abs(riseM)>1e-5) {
          const side=(id,p,q)=>{
            const t=Math.min(.5,.01/Math.hypot(q[0]-p[0],q[2]-p[2]));
            return {id,y:p[1],probe:{x:p[0]+t*(q[0]-p[0]),z:p[2]+t*(q[2]-p[2])}};
          };
          steps.push({stationM:station,x:first[0],z:first[2],riseM,
            before:side(spans.at(-1).owner,prev,path.at(-2)),after:side(top.id,first,last)});
        }
        const run=Math.hypot(last[0]-prev[0],last[2]-prev[2]);
        if (!(run>=.001)) throw Error("Unresolved connector interval");
        spans.push({owner:top.id,fromM:station,toM:station+run,grade:(last[1]-first[1])/run});
        station+=run;
        path.push(last);
        lo=hi;
      }
      start=end;
    }
  }
  if (spans[0].owner!==owners[0].id || spans.at(-1).owner!==owners.at(-1).id)
    throw Error("Connector endpoint owner mismatch");
  return {path,lengthM:station,spans,steps};
}

function axleMargins(path) {
  const probes = [{wheelbaseM:2.6,groundClearanceM:.1},{wheelbaseM:6,groundClearanceM:.3}];
  return probes.map(probe=>{
    const crest=crestIntrusion(path,probe.wheelbaseM);
    if (!crest) throw Error("Insufficient connector length");
    return {...probe,...crest,marginM:probe.groundClearanceM-crest.intrusionM};
  });
}

export function connectorProfile(owners, points) {
  return continuousProfile(projectConnector(owners,points));
}

// Synthetic plan spanning two junctions. Heights come solely from the
// bound ribbons. A missing middle owner cannot be hidden by an overlap.
export function twoTurnProfile(owners,points) {
  if (owners.length!==3 || new Set(owners.map(o=>o.id)).size!==3)
    throw Error("Expected three distinct pavement owners");
  const result=projectBoundPath(owners,points,true);
  if (!result.spans.some(s=>s.owner===owners[1].id)) throw Error("Unused middle pavement");
  return continuousProfile(result);
}

// Two directed GPS roads can share a single physical ribbon.
export function sharedRibbonProfile(owner, points) {
  return continuousProfile(projectBoundPath([owner],points));
}

function continuousProfile({path,lengthM,spans,steps}) {
  if (steps.length) throw Error("Vertical connector step");
  return {lengthM,spans,clearance:axleMargins(path),points:path.map(([x,y,z])=>({x,y,z}))};
}

// Compare the same full lane-turn-lane plan in travel order. Never turn a
// discontinuity into an invented slope or pass it to the axle chord solver.
export function compareConnector(owners, points) {
  const {path,lengthM,spans,steps}=projectConnector(owners,points);
  const gps=points.map(({x,y,z})=>[x,y,z]);
  const grades=points.slice(1).map((b,i)=>{
    const a=points[i];
    return (b.y-a.y)/Math.hypot(b.x-a.x,b.z-a.z);
  });
  const worst=values=>values.reduce((a,b)=>Math.abs(b)>Math.abs(a) ? b : a);
  return {lengthM,steps,
    gps:{worstGrade:worst(grades),clearance:axleMargins(gps)},
    projected:{worstGrade:worst(spans.map(s=>s.grade)),clearance:steps.length ? null : axleMargins(path)}};
}
