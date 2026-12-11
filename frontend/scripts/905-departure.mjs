import { chassisPaths, stock, sweepAxles, wheelPaths } from "./905-wheel-paths.mjs";
import { reviewRampRun, twoTurnProfile } from "./ramp-end-seam.mjs";
import { screenTracks } from "./review-905.mjs";

// Synthetic plan geometry only. No inferred deck height or turn permission.
// Intersect the two directed tangent lines and trim equal distances back
// from their intersection. Keep the far end of the shared lane unchanged.
export function tangentArc([a,b],[c,d],radiusM) {
  const diff=(p,q)=>[p.x-q.x,p.z-q.z];
  const unit=v=>v.map(n=>n/Math.hypot(...v));
  const cross=([x,z],[u,v])=>x*v-z*u;
  const u=unit(diff(b,a)), v=unit(diff(d,c));
  const det=cross(u,v);
  if (!Number.isFinite(radiusM) || radiusM<=0 || !(Math.abs(det)>1e-6))
    throw Error("Invalid departure tangents or radius");
  const angle=Math.atan2(det,u[0]*v[0]+u[1]*v[1]);
  const trim=radiusM*Math.tan(Math.abs(angle)/2);
  const entry=cross(diff(c,a),v)/det-trim;
  const exit=cross(diff(c,a),u)/det+trim;
  if (!(entry>1e-6 && entry<=Math.hypot(...diff(b,a)) && exit>=0 && exit<Math.hypot(...diff(d,c))-1e-6))
    throw Error("Turn does not fit directed lane lengths");
  const start={x:a.x+entry*u[0],z:a.z+entry*u[1]};
  const end={x:c.x+exit*v[0],z:c.z+exit*v[1]};
  const r=Math.sign(det)*radiusM;
  // Limit each change of heading to one degree.
  const count=Math.ceil(Math.abs(angle)*180/Math.PI);
  const points=[start];
  for (let i=1;i<count;i++) {
    const t=angle*i/count;
    const along=r*Math.sin(t), left=r*(1-Math.cos(t));
    points.push({x:start.x+along*u[0]-left*u[1],z:start.z+along*u[1]+left*u[0]});
  }
  return [...points,end];
}

// Called after localSweeps validates the original directed route, levels
// and shared pavement bindings. Only replace its first turn in plan.
export function departureTrials(trial,surfaces,roads,stepM) {
  const [south,ramp,east]=roads;
  const find=(a,b)=>trial.projections.find(p=>p.roads[0]===a && p.roads[1]===b);
  const first=find(south,ramp), second=find(ramp,east);
  const owners=[...new Set([...first.owners,...second.owners])];
  const pavement=owners.map(id=>surfaces.get(id));
  const approach=first.sourcePath, onward=second.sourcePath;
  return [5,6,8].map(radiusM=>{
    const arc=tangentArc(approach,onward,radiusM);
    const points=[approach[0],...arc,...onward.slice(1)];
    return evaluate(roads,owners,pavement,points,radiusM,stepM);
  });
}

// Westbound movements share the first turn. Trim only the far end
// of the connector so the rear axle carries its heading into the arc.
export function westboundTurn(trial,surfaces,roads,radiusM,stepM) {
  const [east,ramp,exit]=roads;
  const find=(a,b)=>trial.projections.find(p=>p.roads[0]===a && p.roads[1]===b);
  const first=find(east,ramp), second=find(ramp,exit);
  const owners=[...new Set([...first.owners,...second.owners])];
  const approach=first.sourcePath, onward=second.sourcePath;
  const arc=tangentArc(onward,onward.slice(-2),radiusM);
  const points=[...approach.slice(0,-1),...arc,onward.at(-1)];
  return evaluate(roads,owners,owners.map(id=>surfaces.get(id)),points,radiusM,stepM);
}

function evaluate(roads,owners,pavement,points,radiusM,stepM) {
  const cars=chassisPaths(pavement,points,.1);
  const paths=stock.map(body=>{
    const {frontZ,rearZ,halfLength}=body;
    const {poses,peakSteerDeg}=sweepAxles(points,frontZ-rearZ,stepM,halfLength+rearZ);
    return {...body,poses,roads,peakSteerDeg};
  });
  return {radiusM,owners,cars,paths,points,edges:[]};
}

// Project the whole route once so crest chords can straddle either join.
// Wheel tracks retain the original XZ chords and continuous axle heading.
export function reviewTwoTurns(world,duplicate,surfaces,{owners,points}) {
  const pavement=owners.map(id=>surfaces.get(id));
  const {lengthM,spans,clearance,points:projected}=twoTurnProfile(pavement,points);
  const worst=spans.reduce((a,b)=>Math.abs(a.grade)>Math.abs(b.grade) ? a : b);
  const rapier=screenTracks(world,projected,owners,{compareCenter:true});
  const {worstCover,coveredBy}=screenTracks(duplicate,projected,owners);
  const {tracks}=reviewRampRun(pavement,projected);
  return {lengthM,worst,clearance,rapier,tracks,duplicateControl:{worstCover,coveredBy},
    wheelPaths:[wheelPaths(pavement,points,2.6,1.7),wheelPaths(pavement,points,6,2.3)]};
}
