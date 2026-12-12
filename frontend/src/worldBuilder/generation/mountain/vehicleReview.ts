import { centerlineCrestReview } from "./centerlineCrestReview.ts";
import { collisionTrackReader } from "./collisionTrack.ts";
import type { V3 } from "../../document/layoutDocument.ts";
import type { rankProfileCosts } from "./profileRanking.ts";
import { TrackGeometryError, wheelTracks } from "./tracks.ts";

type Probe = { id: string; wheelbaseM: number; trackWidthM: number; clearanceM: number };
type Review = {
  pathProfile: (path: readonly V3[]) => { maxGrade: number };
  crestIntrusion: (path: readonly V3[], wheelbaseM: number) =>
    { intrusionM: number; stationM: number } | null;
};

// The integration caller supplies the matching #542 revision's geometry
// checks. No copies of the GIS, graph or axle solver belong in A5.
export function reviewRankedTracks(result: ReturnType<typeof rankProfileCosts>,
    probes: readonly Probe[], maxGrade: number, review: Review) {
  validate(probes,maxGrade);
  const profiles=result.ranked.map(({id,cost})=>{
    const vehicles=screen(cost.profile,probes,maxGrade,review);
    return {id,passes:vehicles.every(v=>v.passes),vehicles};
  });
  return {selected:profiles.find(p=>p.passes)?.id ?? null,profiles,blocked:result.blocked};
}

/** Review only the chosen profile on its own disposable sculpt. */
export function reviewSculptTracks(profile: Parameters<typeof wheelTracks>[0], tiles: Parameters<typeof collisionTrackReader>[0],
    probes: readonly Probe[], maxGrade: number, review: Review, options: { transverseStations?: boolean } = {}) {
  validate(probes,maxGrade);
  const read = collisionTrackReader(tiles);
  const results = screen(profile,probes,maxGrade,review,read);
  const vehicles = options.transverseStations ? results.map((vehicle, i) => {
    if (vehicle.geometry) return vehicle;
    const transverse = transverseClearance(profile.path, probes[i], read);
    return {...vehicle, transverse, passes: vehicle.passes && transverse.passes};
  }) : results;
  return {passes:vehicles.every(v=>v.passes),vehicles};
}

// Distance from each vertex to the next bend. Collinear survey stations
// do not interrupt a vehicle pose; a heading change does.
function forwardRuns(path: readonly V3[]) {
  const runs = Array<number>(path.length).fill(0);
  let nextX=0, nextZ=0;
  for (let i=path.length-2; i>=0; i--) {
    const dx=path[i+1][0]-path[i][0], dz=path[i+1][2]-path[i][2];
    const length=Math.hypot(dx,dz), x=dx/length, z=dz/length;
    runs[i]=length+(Math.hypot(x-nextX,z-nextZ)<1e-10 ? runs[i+1] : 0);
    nextX=x; nextZ=z;
  }
  return runs;
}

// Sample mesh breaks on the centerline and both tire paths, plus vertices between the tires. At a corner, screen
// both incident headings at the actual track width. Heights along a cut
// are piecewise linear, so one of its mesh breakpoints limits clearance.
function transverseClearance(path: readonly V3[], probe: Probe, read: ReturnType<typeof collisionTrackReader>) {
  let stationM = 0;
  type Witness = {stationM:number; segment:number; point:V3; marginM:number};
  let worst: Witness | null = null;
  let midbodyWorst: Witness | null = null;
  type Wheel = NonNullable<ReturnType<typeof read.wheelSupport>>;
  type Axles<T> = {rear:T[]; front:T[]};
  let vertexWorst: (Witness & {wheelSupport:Axles<V3>; wheelFaces:Axles<Wheel["face"]>}) | null = null;
  const centerCuts = path.slice(1).map((b,i) => read([path[i],b]));
  const crests = centerlineCrestReview(path,centerCuts.map(cut => cut.issue ? [] : cut.path),probe);
  let runStartM=0, runStartSegment=0, runHasPose=false;
  let firstMissingRun: {issue:string; fromM:number; toM:number} | undefined;
  const halfBase = probe.wheelbaseM / 2;
  const ahead=forwardRuns(path), behind=forwardRuns([...path].reverse()).reverse();
  for (let segment = 0; segment < path.length - 1; segment++) {
    const a = path[segment], b = path[segment+1];
    const dx = b[0]-a[0], dz = b[2]-a[2];
    const length = Math.hypot(dx,dz);
    const nx = -dz/length, nz = dx/length;
    const centerline = centerCuts[segment];
    if (centerline.issue) return {passes:false, segmentStartM:stationM, segment, cut:"centerline", evidence:centerline};
    const half = probe.trackWidthM/2;
    const stations = read.axleMeshStations(a,b,half);
    for (const center of centerline.path) stations.add(Math.hypot(center[0]-a[0],center[2]-a[2]));
    const axleAt=(along:number):[V3,V3]=>{
      const x=a[0]+along*dx/length, z=a[2]+along*dz/length;
      return [[x-nx*half,0,z-nz*half],[x+nx*half,0,z+nz*half]];
    };
    const breaks=[...stations].sort((u,v)=>u-v);
    const centerAt=(s:number):V3=>[a[0]+s*dx/length,0,a[2]+s*dz/length];
    for (let i=1;i<breaks.length;i++) {
      const lo=breaks[i-1], hi=breaks[i];
      if (hi-lo<=1e-9) continue;
      for (const t of read.axleClearanceExtrema(centerAt(lo),centerAt(hi),half))
        stations.add(lo+t*(hi-lo));
    }
    // A sparse planar face can span the entire range of valid chassis poses.
    // Include its first and last possible midpoint even without a mesh break.
    const firstPose = Math.max(0, halfBase - (behind[segment+1] - length));
    const lastPose = Math.min(length, ahead[segment] - halfBase);
    if (firstPose <= lastPose) {
      stations.add(firstPose);
      stations.add(lastPose);
      // A wheel entering a dip changes the support plane half a wheelbase
      // away from the mesh edge. Its midpoint can lie within a planar face.
      if (lastPose - firstPose > 1e-9) {
        for (const offset of [-halfBase, halfBase]) {
          const start = centerAt(firstPose + offset), end = centerAt(lastPose + offset);
          for (const travel of read.axleMeshStations(start, end, half))
            stations.add(Math.min(lastPose, firstPose + travel));
        }
      }
    }
    let previous=0;
    for (const along of [...stations].sort((u,v)=>u-v)) {
      // The cuts at either end of a missing strip can both be fully supported.
      // Probe the open interval for missing or conflicting pavement evidence.
      if (along-previous>1e-9) {
        const mid=(previous+along)/2;
        const evidence=read.sectionCoverageIssue(...axleAt(mid));
        if (evidence) return {passes:false,stationM:stationM+mid,segment,cut:"transverse",evidence};
      }
      previous=along;
      const atM=stationM+along;
      const section=read(axleAt(along));
      if (section.issue) return {passes:false, stationM:atM, segment, cut:"transverse", evidence:section};
      const first = section.path[0], last = section.path.at(-1)!;
      // Keep both axles on this straight run when checking the chassis midpoint.
      let corners: number[] | undefined;
      if (along >= firstPose && along <= lastPose) {
        const footprint=[...axleAt(along-halfBase),...axleAt(along+halfBase)];
        const supports=footprint.map(([x,,z])=>read.wheelSupport(x,z));
        if (supports.every((support): support is Wheel=>support!==undefined)) {
          const heights=supports.map(support=>support.y);
          corners=heights;
          const [rl,rr,fl,fr]=heights, twist=rl-rr-fl+fr;
          for (const point of read.nearbyVertices(footprint)) {
            const x=point[0]-footprint[0][0], z=point[2]-footprint[0][2];
            const t=(x*dx+z*dz)/(length*probe.wheelbaseM);
            const f=(x*nx+z*nz)/probe.trackWidthM;
            if (t<0 || t>1 || f<0 || f>1) continue;
            // On the two possible diagonals, the front-right corner's
            // barycentric weight is min(t,f) or max(0,t+f-1).
            const upper=rl+(rr-rl)*f+(fl-rl)*t+
              Math.max(twist*Math.min(t,f),twist*Math.max(0,t+f-1));
            const marginM=upper+probe.clearanceM-point[1];
            if (!vertexWorst || marginM<vertexWorst.marginM) {
              // Each axle pair follows axleAt: negative then positive lateral offset.
              const wheels=footprint.map(([x,,z],i):V3=>[x,heights[i],z]);
              vertexWorst={stationM:atM,segment,point,marginM,
                wheelSupport:{rear:wheels.slice(0,2),front:wheels.slice(2)},
                wheelFaces:{rear:supports.slice(0,2).map(s=>s.face),front:supports.slice(2).map(s=>s.face)}};
            }
          }
        }
      }
      if (corners) {
        runHasPose=true;
        crests.measure(atM,segment,corners);
      }
      for (const point of section.path) {
        const fraction = ((point[0]-first[0])*nx + (point[2]-first[2])*nz)/probe.trackWidthM;
        const supportY = first[1] + fraction*(last[1]-first[1]);
        const marginM = supportY + probe.clearanceM - point[1];
        if (corners) {
          const [rl,rr,fl,fr]=corners;
          const f=Math.min(1,Math.max(0,fraction));
          // Upper of the two support triangulations at wheelbase midpoint.
          // This avoids choosing a favorable chassis diagonal on a twisted road.
          const upper=(1-f)*(rl+fl)/2+f*(rr+fr)/2+
            Math.min(f,1-f)*Math.abs((rr-rl)-(fr-fl))/2;
          const marginM=upper+probe.clearanceM-point[1];
          if (!midbodyWorst || marginM<midbodyWorst.marginM)
            midbodyWorst={stationM:atM,segment,point,marginM};
        }
        if (!worst || marginM < worst.marginM) worst = {stationM:atM,segment,point,marginM};
      }
    }
    stationM += length;
    // forwardRuns ends at a bend or at the final vertex. Interior collinear
    // vertices share the same wheelbase evidence.
    if (ahead[segment] === length) {
      if (!runHasPose && !firstMissingRun) {
        const issue = ahead[runStartSegment] < probe.wheelbaseM ? "short-straight-run" : "missing-four-wheel-support";
        firstMissingRun={issue,fromM:runStartM,toM:stationM};
      }
      runStartM=stationM;
      runStartSegment=segment+1;
      runHasPose=false;
    }
  }
  const longitudinalWorst = crests.worst();
  if (firstMissingRun) {
    const longestStraightM = ahead.reduce((longest, run) => Math.max(longest, run), 0);
    return {passes:false, cut:"midbody", worst, midbodyWorst, longitudinalWorst, vertexWorst, evidence:{...firstMissingRun, longestStraightM, wheelbaseM:probe.wheelbaseM}};
  }
  return {passes:worst !== null && worst.marginM > 0 && midbodyWorst !== null && midbodyWorst.marginM > 0 &&
    (!longitudinalWorst || longitudinalWorst.marginM > 0) && (!vertexWorst || vertexWorst.marginM > 0),
    worst, midbodyWorst, longitudinalWorst, vertexWorst};
}

function validate(probes: readonly Probe[], maxGrade: number) {
  if (!probes.length || new Set(probes.map(p=>p.id)).size!==probes.length ||
      probes.some(p=>!p.id.trim() || ![p.wheelbaseM,p.trackWidthM,p.clearanceM].every(v=>Number.isFinite(v) && v>0)))
    throw Error("Invalid vehicle probes");
  if (!Number.isFinite(maxGrade) || maxGrade<=0 || maxGrade>.16) throw Error("Invalid track grade limit");
}

// Stations are horizontal metres along this wheel's path, starting at its
// first mesh sample. On a bend these differ from centreline stations.
function steepestInterval(path: readonly V3[], review: Review) {
  let stationM=0;
  let peak: {fromM:number; toM:number; from:V3; to:V3; grade:number} | null=null;
  for (let i=1;i<path.length;i++) {
    const from=path[i-1],to=path[i];
    const endM=stationM+Math.hypot(to[0]-from[0],to[2]-from[2]);
    const grade=review.pathProfile([from,to]).maxGrade;
    if (!Number.isFinite(grade) || grade<0) throw Error("Invalid segment grade");
    if (!peak || grade>peak.grade) peak={fromM:stationM,toM:endM,from,to,grade};
    stationM=endM;
  }
  return peak;
}

function screen(profile: Parameters<typeof wheelTracks>[0], probes: readonly Probe[],
    maxGrade: number, review: Review, read?: ReturnType<typeof collisionTrackReader>) {
  return probes.map(probe=>{
    let tracks: ReturnType<typeof wheelTracks>;
    try {
      tracks=wheelTracks(profile,probe.trackWidthM);
    } catch (e) {
      if (!(e instanceof TrackGeometryError)) throw e;
      return {id:probe.id,passes:false,geometry:e.message,tracks:[]};
    }
    const sides=tracks.map(({offsetM,path})=>{
      const sampled=read?.(path);
      if (sampled?.issue) return {offsetM,passes:false,...sampled};
      const evaluated=sampled?.path ?? path;
      const grade=review.pathProfile(evaluated).maxGrade;
      const crest=review.crestIntrusion(evaluated,probe.wheelbaseM);
      if (!Number.isFinite(grade) || grade<0 || (crest!==null &&
          (![crest.intrusionM,crest.stationM].every(v=>Number.isFinite(v) && v>=0))))
        throw Error("Invalid track review evidence");
      const marginM=crest===null ? null : probe.clearanceM-crest.intrusionM;
      const failingGradeInterval=grade>maxGrade+1e-9 ? steepestInterval(evaluated,review) : null;
      return {offsetM,grade,failingGradeInterval,crest,marginM,samples:evaluated.length,passes:grade<=maxGrade+1e-9 && marginM!==null && marginM>0};
    });
    return {id:probe.id,passes:sides.every(t=>t.passes),tracks:sides};
  });
}
