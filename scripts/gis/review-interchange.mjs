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

// Check digitization against the source's own endpoint attributes in
// California zone 6 (US survey feet). This does not establish travel order.
export function nativeSurveyURL() {
  const url = surveyURL();
  url.searchParams.set("f","json");
  url.searchParams.set("outSR","2230");
  url.searchParams.set("returnZ","true");
  url.searchParams.set("outFields","roadsegid,segclass,segstat,oneway,rd20full,fnode,tnode,f_level,t_level,frxcoord,frycoord,toxcoord,toycoord");
  return url;
}

// Caltrans names this movement. Compare the two possible readings of F
// without assigning legal direction to any segment. Return counts only.
function connectorLength(rows, reverse, toleranceFt) {
  const source="SR-905 WB", target="I-5 NB";
  const edges=rows.map(({a,path})=>{
    const ends=[
      {node:a.fnode,level:a.f_level,point:path[0]},
      {node:a.tnode,level:a.t_level,point:path.at(-1)}
    ];
    const [start,end]=reverse ? ends.reverse() : ends;
    return {start,end,name:a.rd20full,kind:String(a.segclass)};
  });
  const queue=edges.filter(e=>e.name===source && e.kind==="1").map(edge=>({edge,length:1}));
  const seen=new Set(queue.map(q=>q.edge));
  for (const {edge,length} of queue) {
    const {node,level,point}=edge.end;
    for (const next of edges) {
      if (seen.has(next) || next.start.node!==node || next.start.level!==level) continue;
      const [x,y]=next.start.point;
      if (Math.hypot(point[0]-x,point[1]-y)>toleranceFt) continue;
      if (next.name===target && next.kind==="1") {
        if (length>1) return length+1;
        continue;
      }
      // Restrict the comparison to the named connector. Class 1 can
      // occur within a ramp, so class alone cannot identify a mainline.
      if (!["I-5 NB ON RA","I-5 NB RA"].includes(next.name)) continue;
      seen.add(next);
      queue.push({edge:next,length:length+1});
    }
  }
  return null;
}

export function reviewNativeSurvey(input) {
  const sr=input?.spatialReference;
  if ((sr?.latestWkid ?? sr?.wkid)!==2230 || input?.error || input?.exceededTransferLimit ||
      !Array.isArray(input?.features) || !input.features.length || input.features.length>1000)
    throw Error("Incomplete native survey or wrong coordinate system");
  const ids=new Set(), toleranceFt=.01, eligible=[];
  const counts={"1":0,"8":0,"9":0};
  const order={forward:0,reversed:0,ambiguous:0,unmatched:0,missing:0};
  const codes={F:0,T:0,B:0,unknown:0};
  const z={advertised:input.hasZ===true,zero:0,nonzero:0,missing:0};
  let unconfirmed=0, maxForwardErrorFt=null;
  for (const {attributes:a,geometry} of input.features) {
    if (!Number.isSafeInteger(a?.roadsegid) || a.roadsegid<=0 || ids.has(a.roadsegid) ||
        !classes.includes(String(a.segclass))) throw Error("Invalid native survey record");
    ids.add(a.roadsegid);
    counts[a.segclass]++;
    if (!["C","M"].includes(a.segstat)) unconfirmed++;
    codes[["F","T","B"].includes(a.oneway) ? a.oneway : "unknown"]++;
    const paths=geometry?.paths;
    if (!Array.isArray(paths) || paths.length!==1 || !Array.isArray(paths[0]) || paths[0].length<2)
      throw Error("Expected a single native path");
    const [path]=paths;
    for (const point of path) {
      if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1]))
        throw Error("Invalid native vertex");
      // Without hasZ, a third ordinate can be a measure.
      if (!z.advertised || !Number.isFinite(point[2])) z.missing++;
      else if (point[2]===0) z.zero++;
      else z.nonzero++;
    }
    const {frxcoord:x,frycoord:y,toxcoord:u,toycoord:v}=a;
    if (![x,y,u,v].every(Number.isFinite)) { order.missing++; continue; }
    const error=(first,last)=>Math.max(Math.hypot(x-first[0],y-first[1]),Math.hypot(u-last[0],v-last[1]));
    const forward=error(path[0],path.at(-1)), reverse=error(path.at(-1),path[0]);
    if (forward<=toleranceFt && reverse<=toleranceFt) order.ambiguous++;
    else if (forward<=toleranceFt) {
      order.forward++;
      if (a.oneway==="F" && ["C","M"].includes(a.segstat) && a.fnode!==a.tnode &&
          [a.fnode,a.tnode].every(n=>Number.isSafeInteger(n) && n>0) &&
          [a.f_level,a.t_level].every(n=>Number.isInteger(n) && n>=0 && n<=9))
        eligible.push({a,path});
      maxForwardErrorFt=Math.max(maxForwardErrorFt ?? 0,forward);
    } else if (reverse<=toleranceFt) order.reversed++;
    else order.unmatched++;
  }
  return {status:"survey_reference_only",directionVerified:false,deckVerified:false,
    records:ids.size,counts,unconfirmed,toleranceFt,maxForwardErrorFt,order,codes,z,
    west905ToNorth5:{eligible:eligible.length,
      forwardSegments:connectorLength(eligible,false,toleranceFt),
      reverseSegments:connectorLength(eligible,true,toleranceFt)}};
}

async function fetchSurvey(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(45000), redirect: "error" });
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

// One attribute-only lookup across all road classes. Matching a node number
// never establishes physical continuity, a legal turn or a measured deck.
export function adjoiningURL(openEnds) {
  const nodes = [...new Set(openEnds.map(e => e.at.split("@")[0]))];
  if (!nodes.length || nodes.length > 100 ||
      nodes.some(n => !/^[1-9]\d*$/.test(n) || !Number.isSafeInteger(Number(n))))
    throw Error("Expected 1–100 source nodes");
  const list = nodes.join(",");
  const url = new URL(layer + "/query");
  url.search = new URLSearchParams({
    where: `fnode IN (${list}) OR tnode IN (${list})`, returnGeometry: "false", f: "json",
    outFields: "roadsegid,segclass,segstat,fnode,tnode,f_level,t_level"
  });
  return url;
}

export function traceOpenEnds(openEnds, response) {
  if (response?.error || response?.exceededTransferLimit || !Array.isArray(response?.features) ||
      response.features.length > 1000) throw Error("Incomplete adjoining roads");
  const seen = new Set();
  const arms = new Map();
  for (const {attributes} of response.features) {
    const field = key => attributes?.[key] ?? attributes?.[key.toUpperCase()];
    const id = field("roadsegid");
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) throw Error("Invalid adjoining road ID");
    if (!/^\d+$/.test(String(field("segclass")))) throw Error("Invalid adjoining class");
    seen.add(id);
    for (const side of ["f","t"]) {
      const node = field(side + "node");
      if (!Number.isSafeInteger(node) || node <= 0) throw Error("Invalid adjoining node");
      if (!arms.has(node)) arms.set(node, []);
      arms.get(node).push({id:String(id), level:field(side + "_level"),
        confirmed:["C","M"].includes(field("segstat")), highway:classes.includes(String(field("segclass")))});
    }
  }
  return openEnds.map(({at,id}) => {
    const [node,level] = at.split("@").map(Number);
    const neighbors = arms.get(node) ?? [];
    if (!neighbors.some(a => a.id === id && a.level === level && a.confirmed))
      throw Error("Adjoining lookup missing original endpoint");
    const counts = {highway:0, otherRoad:0, unconfirmed:0, otherLevel:0, unknownLevel:0};
    for (const arm of neighbors) {
      if (arm.id === id) continue;
      if (!Number.isInteger(arm.level) || arm.level < 0 || arm.level > 9) counts.unknownLevel++;
      else if (arm.level !== level) counts.otherLevel++;
      else if (!arm.confirmed) counts.unconfirmed++;
      else if (arm.highway) counts.highway++;
      else counts.otherRoad++;
    }
    return {at,id,...counts};
  });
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
  if (!file || process.argv.length>4 && (file!=="--pilot" || !["--native","--trace"].includes(process.argv[3]) || process.argv.length>5))
    throw Error("Usage: node scripts/gis/review-interchange.mjs --pilot [--native | --trace] | INPUT.geojson");
  if (file==="--pilot" && process.argv[3]==="--native") {
    const native=reviewNativeSurvey(await fetchSurvey(nativeSurveyURL()));
    console.log(JSON.stringify(native,null,2));
    if (native.order.forward!==native.records || native.unconfirmed || native.codes.unknown ||
        classes.some(c=>!native.counts[c]) || !native.west905ToNorth5.forwardSegments ||
        native.west905ToNorth5.reverseSegments!==null) process.exitCode=1;
  } else {
    const input = file === "--pilot" ? await fetchSurvey(surveyURL()) : JSON.parse(readFileSync(file, "utf8"));
    const report = reviewInterchange(input);
    if (process.argv[3] === "--trace") {
      if (file !== "--pilot") throw Error("Only the public pilot can request adjoining roads");
      report.adjoining = report.openEnds.length
        ? traceOpenEnds(report.openEnds, await fetchSurvey(adjoiningURL(report.openEnds))) : [];
    }
    console.log(JSON.stringify(report, null, 2));
    if (report.issues.length || report.openEnds.length) process.exitCode = 1;
  }
}
