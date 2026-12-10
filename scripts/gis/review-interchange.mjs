/** Source coverage only. No coordinates, inferred heights or routing edges in the report. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sources from "../../frontend/src/worldBuilder/roads/regionalGISIntake.json" with { type: "json" };
import { region, ground } from "../../frontend/src/worldBuilder/generation/binationalGeo.ts";
import frame from "../../frontend/src/worldBuilder/generation/binationalFrame.json" with { type: "json" };
import { prepareRoadCenterlines } from "./prepare-road-centerlines.mjs";

const layer = sources.sources.find(s => s.id === "sangis_all").layer;
const bounds = [-117.082, 32.557, -117.066, 32.573];
const classes = ["1", "8", "9"];
const byteLimit = 4_000_000;

export function surveyURL() {
  const query = new URL(layer + "/query");
  query.search = new URLSearchParams({
    where: "segclass IN ('1','8','9')", geometry: bounds.join(","),
    geometryType: "esriGeometryEnvelope", spatialRel: "esriSpatialRelIntersects",
    inSR: "4326", outSR: "4326", returnGeometry: "true", returnZ: "false", f: "geojson",
    outFields: "roadsegid,rd20name,segclass,segstat,fnode,tnode,f_level,t_level,oneway"
  });
  return query;
}

async function fetchPilot() {
  const response = await fetch(surveyURL(), { signal: AbortSignal.timeout(45000), redirect: "error" });
  if (!response.ok) throw Error("Roads_All request failed: " + response.status);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > byteLimit) throw Error("Survey response too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function reviewInterchange(input) {
  if (input?.error || input?.exceededTransferLimit || input?.properties?.exceededTransferLimit ||
      !Array.isArray(input?.features) || !input.features.length)
    throw Error("Missing or truncated interchange survey");
  for (const feature of input.features) {
    const raw = feature?.properties;
    if (feature?.geometry?.type !== "LineString" ||
        !Number.isSafeInteger(raw?.roadsegid ?? raw?.ROADSEGID) || (raw.roadsegid ?? raw.ROADSEGID) <= 0)
      throw Error("Review split geometry or missing ROADSEGID before matching endpoints");
    if (!classes.includes(String(raw.segclass ?? raw.SEGCLASS)))
      throw Error("Expected mainlines, transitions and on/off ramps only");
  }
  const survey = prepareRoadCenterlines(input, {
    sourceId: "sangis_all", bounds: frame.bounds, project: region.project,
    elevation: (x, z) => ground(x, z), maxFeatures: 1000
  });
  if (survey.imported !== input.features.length) throw Error("Incomplete coverage in the regional frame");

  const groups = new Map(), counts = { "1": 0, "8": 0, "9": 0 }, issues = [];
  const problem = (code, ids, at) => issues.push({ code, ids, at });
  for (const f of survey.features) {
    const t = f.source_topology, id = f.source_feature_id;
    counts[t.segment_class]++;
    // Recorded or proposed geometry can never close a gap in the candidate network.
    if (!["C","M"].includes(t.status)) {
      problem("status_unconfirmed", [id]);
      continue;
    }
    if (![t.from,t.to].every(n => Number.isSafeInteger(n) && n > 0) || t.from === t.to ||
        ![t.from_level,t.to_level].every(n => Number.isInteger(n) && n >= 0 && n <= 9)) {
      problem("invalid_node_or_level", [id]);
      continue;
    }
    if (!["F","T","B"].includes(t.oneway) || (t.oneway === "B" && f.road_class === "motorway_link"))
      problem("direction_needs_review", [id]);
    // Direction codes refer to address order. Do not assume coordinate order is travel order.
    for (const [node,level,p] of [[t.from,t.from_level,f.game_frame_profile[0]],
                                  [t.to,t.to_level,f.game_frame_profile.at(-1)]]) {
      const key = node + "@" + level;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ id, p });
    }
  }

  const joins = [], openEnds = [];
  for (const [key, arms] of groups) {
    const ids = arms.map(a => a.id).sort();
    if (ids.length === 1) {
      openEnds.push({ at: key, id: ids[0] });
      continue;
    }
    // All pairs must agree within one centimetre at game scale. Never snap by proximity.
    if (arms.some(({p}) => arms.some(({p:q}) => Math.hypot(p[0]-q[0], p[2]-q[2]) > .01)))
      problem("endpoint_disagreement", ids, key);
    else joins.push({ at: key, ids });
  }
  for (const c of classes) if (counts[c] === 0) problem("class_absent_from_clip", [], c);
  return {
    status: "survey_reference_only", directionVerified: false, deckVerified: false,
    source: survey.source_id, counts, joins, openEnds, issues
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) throw Error("Usage: node scripts/gis/review-interchange.mjs --pilot | INPUT.geojson");
  const input = file === "--pilot" ? await fetchPilot() : JSON.parse(readFileSync(file, "utf8"));
  const report = reviewInterchange(input);
  console.log(JSON.stringify(report, null, 2));
  if (report.issues.length || report.openEnds.length) process.exitCode = 1;
}
