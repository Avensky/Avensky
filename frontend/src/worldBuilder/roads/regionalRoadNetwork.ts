/** Authoring-time regional road graph, not a physics runtime or imported GIS map.
 * All coordinates use projected game metres; GIS data must first pass an explicit
 * projection, elevation datum, rights-of-way and license intake.
 */
export type RoadV3 = readonly [number, number, number];
export type RoadClass = "motorway" | "motorway_link" | "arterial" | "collector" |
  "residential" | "alley" | "service" | "parking_aisle" | "mountain" | "tunnel";
export type RoadNodeKind = "junction" | "merge" | "diverge" | "cul_de_sac" |
  "turnaround" | "property_access" | "parking_access" | "garage_access" |
  "tunnel_portal" | "district_gateway";
export type RoadNode = { id: string; kind: RoadNodeKind; position: RoadV3 };
export type RoadLink = {
  id: string; from: string; to: string; kind: RoadClass; lanes: number;
  direction: "one_way" | "two_way"; path: readonly RoadV3[];
  turn?: "none" | "u_turn"; speed_kph?: number;
  structure?: "surface" | "bridge" | "tunnel" | "ramp" | "viaduct";
};
export type RoadDestination = {
  id: string; name: string;
  category: "garage" | "parking_lot" | "parking_structure" | "shopping_center" |
    "service_station" | "race_site" | "residence" | "tow_yard";
  roadNode: string; spaces?: number;
};
export type RoadNetwork = { nodes: readonly RoadNode[]; links: readonly RoadLink[];
  destinations: readonly RoadDestination[] };
export type RoadIssue = { code: string; id: string; detail: string };
const validId = (value: string) => /^[a-z][a-z0-9_-]*$/.test(value);
const finite = (v: RoadV3) => Array.isArray(v) && v.length === 3 &&
  v.every(n => Number.isFinite(n) && Math.abs(n) < 1_000_000);
const planLength = (a: RoadV3, b: RoadV3) => Math.hypot(a[0]-b[0], a[2]-b[2]);
export function reviewGradeLimit(kind: RoadClass) {
  return kind==="motorway" ? .09 : kind==="motorway_link" ? .12 :
    kind==="parking_aisle" || kind==="mountain" ? .16 : .20;
}
export function roadGrade(a: RoadV3, b: RoadV3) {
  const horizontal = planLength(a,b);
  return horizontal < .001 ? Infinity : Math.abs(b[1]-a[1]) / horizontal;
}
export function pathProfile(path: readonly RoadV3[]) {
  const grades: number[] = [];
  let length = 0, drop = 0;
  for(let i=1;i<path.length;i++) {
    const a = path[i-1], b = path[i], horizontal=planLength(a,b);
    length += horizontal;
    drop += a[1]-b[1];
    grades.push(roadGrade(a,b));
  }
  return { length, verticalDrop:drop, maxGrade:grades.length?Math.max(...grades):Infinity };
}
/** Reverse traversal finds every origin that can reach one of the exits. */
export function graphReachable(net: RoadNetwork, start: string | readonly string[], reverse = false) {
  const edges = new Map<string,string[]>();
  for(const n of net.nodes) edges.set(n.id,[]);
  for(const l of net.links) {
    if(!edges.has(l.from)||!edges.has(l.to))continue;
    const [a,b] = reverse ? [l.to,l.from] : [l.from,l.to];
    edges.get(a)!.push(b);
    if(l.direction==="two_way")edges.get(b)!.push(a);
  }
  const visited=new Set<string>();
  const queue=typeof start === "string" ? [start] : [...start];
  for(let i=0;i<queue.length;i++) {
    const node=queue[i];
    if(visited.has(node)||!edges.has(node))continue;
    visited.add(node);
    queue.push(...edges.get(node)!);
  }
  return visited;
}

/** Conservative lane / gradient screening before the existing terrain cuts,
 * curvature-fitting, rail geometry and Rapier surface collision checks.
 * Thresholds are design-review heuristics, not legal road standards.
 */
export function auditRoadNetwork(net: RoadNetwork): RoadIssue[] {
  const issues: RoadIssue[]=[];
  const nodes=new Map<string,RoadNode>(), used=new Set<string>();
  function issue(code:string,id:string,detail:string){issues.push({code,id,detail});}
  for(const n of net.nodes) {
    if(!validId(n.id)||used.has(n.id))issue("invalid_or_duplicate_node",n.id,"Use a unique stable node identifier");
    if(!finite(n.position))issue("invalid_position",n.id,"Node coordinates must be finite projected metres");
    used.add(n.id);nodes.set(n.id,n);
  }
  const links=new Set<string>();
  for(const l of net.links) {
    if(!validId(l.id)||links.has(l.id))issue("invalid_or_duplicate_link",l.id,"Road IDs must remain stable and unique");
    links.add(l.id);
    if(!nodes.has(l.from)||!nodes.has(l.to)||l.from===l.to)
      issue("invalid_ends",l.id,"Road endpoints need distinct known junctions");
    if(!Array.isArray(l.path)||l.path.length<2||l.path.some(p=>!finite(p))) {
      issue("invalid_path",l.id,"Road centerline requires at least two finite points");
      continue;
    }
    for(const [end,p] of [[l.from,l.path[0]],[l.to,l.path[l.path.length-1]]] as const){
      const node=nodes.get(end);
      if(node && finite(node.position) && (planLength(node.position,p)>.75 || Math.abs(node.position[1]-p[1])>.4))
        issue("detached_endpoint",l.id,`Centerline must join ${end} within 0.75 m horizontal and 0.4 m vertical`);
    }
    if(!Number.isInteger(l.lanes)||l.lanes<1||l.lanes>8)
      issue("invalid_lanes",l.id,"A road segment must have between 1 and 8 lanes");
    if(l.direction!=="one_way" && l.direction!=="two_way")
      issue("unverified_direction",l.id,"Resolve travel direction before routing");
    if(l.kind==="motorway_link" && l.direction!=="one_way")
      issue("ramp_direction",l.id,"Motorway ramp must be one-way unless an explicitly engineered two-way access is modeled");
    if(l.structure==="tunnel" && l.kind==="alley")
      issue("tunnel_service",l.id,"Alley tunnels require explicit service clearance design");
    if(l.turn==="u_turn" && (l.kind==="motorway" || l.kind==="motorway_link"))
      issue("illegal_motorway_uturn",l.id,"Use a grade-separated turnaround/interchange, not a motorway U-turn");
    const profile=pathProfile(l.path);
    if(profile.length<.1)issue("zero_length",l.id,"Road geometry needs nonzero planar length");
    const gradeLimit=reviewGradeLimit(l.kind);
    if(profile.maxGrade>gradeLimit+1e-5)
      issue("steep_grade",l.id,`Maximum local grade ${(profile.maxGrade*100).toFixed(1)}% exceeds design-review ${gradeLimit*100}%`);
    if(l.structure==="tunnel" && (nodes.get(l.from)?.kind!=="tunnel_portal" &&
       nodes.get(l.to)?.kind!=="tunnel_portal"))
      issue("missing_tunnel_portal",l.id,"At least one named tunnel portal must be an endpoint");
  }
  const destinations=new Set<string>();
  for(const d of net.destinations) {
    if(!validId(d.id)||destinations.has(d.id))
      issue("invalid_or_duplicate_destination",d.id,"Each property needs a stable unique destination ID");
    destinations.add(d.id);
    if(!nodes.has(d.roadNode))issue("orphan_destination",d.id,"Parking or property needs a physical connected access node");
    if(d.spaces!==undefined&&(!Number.isSafeInteger(d.spaces)||d.spaces<0))
      issue("invalid_capacity",d.id,"Parking capacity cannot be negative or fractional");
    if(d.category==="parking_structure" && (!d.spaces||d.spaces<2))
      issue("parking_structure_capacity",d.id,"Multi-level parking must declare at least two spaces");
  }
  const connections=new Map<string,number>();
  for(const l of net.links) {
    connections.set(l.from,(connections.get(l.from)??0)+1);
    connections.set(l.to,(connections.get(l.to)??0)+1);
  }
  for(const n of net.nodes) {
    if(n.kind==="cul_de_sac" && connections.get(n.id)!==1)
      issue("invalid_dead_end",n.id,"Dead-end terminal should have exactly one approach");
    if(n.kind==="cul_de_sac" && !net.links.some(l=>l.from===n.id||l.to===n.id))
      issue("unreachable_dead_end",n.id,"Dead-end street requires an approach");
    if(["garage_access","parking_access"].includes(n.kind) && !connections.get(n.id))
      issue("unconnected_access",n.id,"Driveways and garage ramps must join the road graph");
  }
  return issues;
}
