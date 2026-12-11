import { auditRoadNetwork, graphReachable, type RoadNetwork, type RoadV3 } from "./regionalRoadNetwork.ts";
import { InvalidTaper, crestIntrusion, pavementCrossings, type Crossing, type DistrictLink } from "./roadClearance.ts";

export type RoadDistrict = Omit<RoadNetwork, "links"> & { links: readonly DistrictLink[] };
export type ClearanceProbe = { wheelbaseM: number; groundClearanceM: number; requiredHeadroomM: number };

type Approach = { link: DistrictLink; reversed: boolean };
type Crest = NonNullable<ReturnType<typeof crestIntrusion>> & { id: string };

/** Points going away from a junction. Stop after the furthest possible axle contact. */
function approach({ link, reversed }: Approach, wheelbaseM: number) {
  const points: RoadV3[] = [];
  let distance = 0;
  for (let i = 0; i < link.path.length && distance < wheelbaseM; i++) {
    const p = link.path[reversed ? link.path.length - 1 - i : i];
    const prev = points[i - 1];
    if (prev) distance += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
    points.push(p);
  }
  return points;
}

/** Offline screening of an authored district. Never promote survey observations to a driveable map. */
export function reviewRoadDistrict(net: RoadDistrict, probe: ClearanceProbe) {
  const issues = auditRoadNetwork(net);
  const crossings: Crossing[] = [], crests: Crest[] = [];
  const result = { issues, crossings, crests };
  const issue = (code: string, id: string, detail: string) => issues.push({ code, id, detail });
  const dimensions = [probe?.wheelbaseM, probe?.groundClearanceM, probe?.requiredHeadroomM];
  if (!dimensions.every(n => Number.isFinite(n) && n > 0))
    issue("invalid_probe", "vehicle", "Specify positive wheelbase, ground clearance and required headroom in metres");
  const gateways = net.nodes.filter(n => n.kind === "district_gateway").map(n => n.id);
  if (!gateways.length || !net.links.length)
    issue("missing_gateway", "district", "Connect the district to a gateway before checking access");
  if (issues.length) return result;

  const nodes = new Map(net.nodes.map(n => [n.id, n]));
  const levels = new Map<string, number>();
  const approaches = new Map<string, Approach[]>();
  for (const link of net.links) {
    if (!Number.isFinite(link.widthM) || link.widthM <= 0 ||
        (link.deckDepthM !== undefined && (!Number.isFinite(link.deckDepthM) || link.deckDepthM <= 0)))
      issue("invalid_section", link.id, "Use positive finite pavement width and structural depth");
    for (const reversed of [false, true]) {
      const id = reversed ? link.to : link.from;
      const level = reversed ? link.toLevel : link.fromLevel;
      if (!Number.isSafeInteger(level))
        issue("missing_level", link.id, `Confirm the endpoint level at ${id}`);
      else if (levels.has(id) && levels.get(id) !== level)
        issue("level_mismatch", link.id, `Junction ${id} combines levels ${levels.get(id)} and ${level}`);
      else levels.set(id, level);
      const p = link.path[reversed ? link.path.length - 1 : 0];
      const node = nodes.get(id)!;
      // A loose survey snap is insufficient for a wheel-contact seam.
      if (p.some((v, axis) => Math.abs(v - node.position[axis]) > 1e-5))
        issue("unsnapped_seam", link.id, `Snap the driving surface to the exact position of ${id}`);
      const arms = approaches.get(id) ?? [];
      arms.push({ link, reversed });
      approaches.set(id, arms);
    }
  }
  if (issues.length) return result;

  const inbound = graphReachable(net, gateways), outbound = graphReachable(net, gateways, true);
  for (const node of net.nodes) {
    if (!approaches.has(node.id)) issue("isolated_node", node.id, "No approach reaches this node");
    if (!inbound.has(node.id)) issue("no_entry", node.id, "No directed path from a district gateway");
    if (!outbound.has(node.id)) issue("no_exit", node.id, "No directed path back to a district gateway");
  }

  try {
    result.crossings = pavementCrossings(net.links);
  } catch (error) {
    if (!(error instanceof InvalidTaper)) throw error;
    issue("invalid_taper", error.linkId, error.message);
    return result;
  }
  for (const crossing of result.crossings) {
    const { upper, lower, surfaceGapM, headroomM } = crossing;
    const id = upper + "/" + lower;
    if (surfaceGapM < 1e-5)
      issue("surface_conflict", id, "Split both roads at a shared junction or separate their elevations");
    else if (headroomM === null)
      issue("unknown_underside", id, "Supply the upper deck depth before approving clearance");
    else if (headroomM + 1e-8 < probe.requiredHeadroomM)
      issue("low_headroom", id, `Minimum headroom ${headroomM.toFixed(3)} m, need ${probe.requiredHeadroomM} m`);
  }

  function screen(id: string, path: readonly RoadV3[]) {
    const crest = crestIntrusion(path, probe.wheelbaseM);
    if (!crest) {
      issue("short_profile", id, "Extend the profile to cover a full wheelbase");
      return;
    }
    if (crest.intrusionM > 1e-8) crests.push({ id, ...crest });
    if (crest.intrusionM + 1e-8 >= probe.groundClearanceM)
      issue("crest_contact", id, `Road rises ${crest.intrusionM.toFixed(3)} m above the axle chord at ${crest.stationM.toFixed(2)} m`);
  }
  for (const link of net.links) screen(link.id, link.path);
  // Check through movements across link boundaries too. Turns require an authored curve.
  for (const [id, arms] of approaches) {
    if (arms.length < 2) continue;
    const paths = arms.map(arm => approach(arm, probe.wheelbaseM));
    for (let i = 0; i < arms.length; i++) {
      for (let j = i + 1; j < arms.length; j++) {
        const a = arms[i], b = arms[j];
        const [p, q] = paths[i], r = paths[j][1];
        const dx = q[0] - p[0], dz = q[2] - p[2], ex = r[0] - p[0], ez = r[2] - p[2];
        const cos = (dx * ex + dz * ez) / (Math.hypot(dx, dz) * Math.hypot(ex, ez));
        if (cos > .999999) issue("duplicate_approach", id, "Coincident approaches share a junction");
        if (cos > -Math.cos(Math.PI / 6)) continue;
        if (a.link.direction === "one_way" && b.link.direction === "one_way" && a.reversed === b.reversed) continue;
        screen(`${a.link.id}/${id}/${b.link.id}`, [...paths[i]].reverse().concat(paths[j].slice(1)));
      }
    }
  }
  return result;
}
