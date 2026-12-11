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

function classTwoNames({eastbound,westbound}) {
  return [eastbound && "SR-905 EB",westbound && "SR-905 WB"].filter(Boolean);
}

// Check digitization against the source's own endpoint attributes in
// California zone 6 (US survey feet). This does not establish travel order.
export function nativeSurveyURL(options={}) {
  const url = surveyURL();
  // Preserve the original class 1/8/9 clip and the eastbound-only control.
  const names=classTwoNames(options);
  if (names.length) {
    const filter=names.length===1 ? "='"+names[0]+"'" : " IN ('"+names.join("','")+"')";
    url.searchParams.set("where",url.searchParams.get("where")+" OR (segclass='2' AND rd20full"+filter+")");
  }
  if (options.tocayo)
    url.searchParams.set("where",url.searchParams.get("where")+" OR (segclass='3' AND rd20full='TOCAYO AV')");
  url.searchParams.set("f","json");
  url.searchParams.set("outSR","2230");
  url.searchParams.set("returnZ","true");
  url.searchParams.set("outFields","roadsegid,segclass,segstat,oneway,rd20full,fnode,tnode,f_level,t_level,frxcoord,frycoord,toxcoord,toycoord");
  return url;
}

// Caltrans names the movements, not the individual segment identities.
// Keep each candidate search on its own mainlines and connector names.
const movements = {
  west905ToNorth5: ["SR-905 WB","I-5 NB",["I-5 NB ON RA","I-5 NB RA"]],
  north5ToEast905: ["I-5 NB","SR-905 EB",["I-5 NB OFF RA","SR-905 EB ON RA","SR-905 EB RA"]],
  south5ToEast905: ["I-5 SB","SR-905 EB",["I-5 SB OFF RA","SR-905 EB ON RA","SR-905 EB RA"]],
};
const westernMovements = {
  west905ToSouth5: ["SR-905 WB","I-5 SB",["SR-905 WB OFF RA","I-5 SB ON RA"]],
  north5ToWest905: ["I-5 NB","SR-905 WB",["I-5 NB OFF RA","I-5 NB RA","SR-905 WB RA"]],
  south5ToWest905: ["I-5 SB","SR-905 WB",["I-5 SB OFF RA","I-5 SB RA","SR-905 WB RA"]],
};
function studyMovements({westbound}) {
  return westbound ? {...movements,...westernMovements} : movements;
}

function nativeEdges(rows, reverse) {
  return rows.map(({a,path})=>{
    const ends=[
      {node:a.fnode,level:a.f_level,point:path[0]},
      {node:a.tnode,level:a.t_level,point:path.at(-1)}
    ];
    const [start,end]=reverse ? ends.reverse() : ends;
    return {start,end,name:a.rd20full,kind:String(a.segclass)};
  });
}

function meets({end},{start},toleranceFt) {
  return end.node===start.node && end.level===start.level &&
    Math.hypot(end.point[0]-start.point[0],end.point[1]-start.point[1])<=toleranceFt;
}

// Diagnostic only. The southbound exit branches off a shared approach
// labelled eastbound. Stop at the shared off-ramp, never traverse it
// backwards to manufacture a westbound mainline connection.
function sharedExitEntries(edges,toleranceFt) {
  const select=(name,kind)=>edges.filter(e=>e.name===name && e.kind===kind);
  const starts=select("I-5 SB","1"), approach=select("SR-905 EB ON RA","1");
  const queue=[...starts], seen=new Set(starts);
  for (const edge of queue) for (const next of approach) {
    if (!seen.has(next) && meets(edge,next,toleranceFt)) {
      seen.add(next);
      queue.push(next);
    }
  }
  const exits=select("I-5 SB OFF RA","9").filter(exit=>
    queue.some(edge=>meets(edge,exit,toleranceFt)));
  const west=select("SR-905 WB","1");
  return select("SR-905 WB OFF RA","9").filter(entry=>
    exits.some(exit=>meets(exit,entry,toleranceFt)) &&
    west.some(edge=>meets(edge,entry,toleranceFt)));
}

// Count distinct contacts, never add a bidirectional surface street to
// the motorway search. Either end can touch the final exit in source order.
function tocayoContacts(edges,streets,toleranceFt) {
  const queue=sharedExitEntries(edges,toleranceFt);
  const seen=new Set(queue);
  const onward=edges.filter(e=>e.name==="SR-905 WB OFF RA" && e.kind==="9");
  for (const edge of queue) for (const next of onward) {
    if (!seen.has(next) && meets(edge,next,toleranceFt)) {
      seen.add(next);
      queue.push(next);
    }
  }
  return streets.filter(street=>queue.some(edge=>
    meets(edge,street,toleranceFt) || meets(edge,{start:street.end},toleranceFt))).length;
}

// Independent geometric control in California zone 6. Each chord must
// decrease easting beyond endpoint tolerance. Only the B-coded surface
// street may be oriented either way. Keep this out of motorway routing.
function westwardTocayo(edges,streets,toleranceFt) {
  const west=({start,end})=>start.point[0]-end.point[0]>toleranceFt;
  const entries=sharedExitEntries(edges,toleranceFt).filter(west);
  const exits=edges.filter(e=>e.name==="SR-905 WB OFF RA" && e.kind==="9" && west(e));
  const queue=entries.map(edge=>({edge,exitRecords:1}));
  const seen=new Set(entries);
  const links=streets.map(({start,end})=>west({start,end}) ? {start,end} : {start:end,end:start}).filter(west);
  let shortest=null, reached=0;
  for (const {edge,exitRecords} of queue) {
    if (edge.kind==="9") for (const next of exits) {
      if (seen.has(next) || !meets(edge,next,toleranceFt)) continue;
      seen.add(next);
      queue.push({edge:next,exitRecords:exitRecords+1});
    }
    for (const street of links) {
      if (seen.has(street) || !meets(edge,street,toleranceFt)) continue;
      seen.add(street);
      shortest ??= exitRecords;
      reached++;
      queue.push({edge:street,exitRecords});
    }
  }
  return {shortestExitRecords:shortest,streetRecords:reached};
}

function connectorLength(edges, toleranceFt, [source,target,ramps]) {
  const queue=edges.filter(e=>e.name===source && e.kind==="1").map(edge=>({edge,length:1}));
  const seen=new Set(queue.map(q=>q.edge));
  for (const {edge,length} of queue) {
    for (const next of edges) {
      if (seen.has(next) || !meets(edge,next,toleranceFt)) continue;
      // A class 2 mainline can extend the approach or departure. Its
      // name fixes the phase. Never skip the ramp or re-enter one on exit.
      const approach=edge.name===source;
      if (next.name===target && next.kind==="1") {
        if (!approach) return length+1;
        continue;
      }
      if (next.kind==="2") {
        if (next.name!==(approach ? source : target)) continue;
      } else if (edge.name===target || !ramps.includes(next.name)) continue;
      seen.add(next);
      queue.push({edge:next,length:length+1});
    }
  }
  return null;
}

export function reviewNativeSurvey(input,options={}) {
  const names=classTwoNames(options);
  const sr=input?.spatialReference;
  if ((sr?.latestWkid ?? sr?.wkid)!==2230 || input?.error || input?.exceededTransferLimit ||
      !Array.isArray(input?.features) || !input.features.length || input.features.length>1000)
    throw Error("Incomplete native survey or wrong coordinate system");
  const ids=new Set(), toleranceFt=.01, eligible=[], streets=[];
  const counts={"1":0,"8":0,"9":0};
  if (names.length) counts["2"]=0;
  if (options.tocayo) counts["3"]=0;
  const order={forward:0,reversed:0,ambiguous:0,unmatched:0,missing:0};
  const codes={F:0,T:0,B:0,unknown:0};
  const z={advertised:input.hasZ===true,zero:0,nonzero:0,missing:0};
  let unconfirmed=0, maxForwardErrorFt=null;
  for (const {attributes:a,geometry} of input.features) {
    const street=options.tocayo && String(a?.segclass)==="3" && a.rd20full==="TOCAYO AV";
    const extra = String(a?.segclass)==="2" && names.includes(a.rd20full);
    if (!Number.isSafeInteger(a?.roadsegid) || a.roadsegid<=0 || ids.has(a.roadsegid) ||
        (!street && !extra && !classes.includes(String(a.segclass)))) throw Error("Invalid native survey record");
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
      if (a.oneway===(street ? "B" : "F") && ["C","M"].includes(a.segstat) && a.fnode!==a.tnode &&
          [a.fnode,a.tnode].every(n=>Number.isSafeInteger(n) && n>0) &&
          [a.f_level,a.t_level].every(n=>Number.isInteger(n) && n>=0 && n<=9))
        (street ? streets : eligible).push({a,path});
      maxForwardErrorFt=Math.max(maxForwardErrorFt ?? 0,forward);
    } else if (reverse<=toleranceFt) order.reversed++;
    else order.unmatched++;
  }
  const forward=nativeEdges(eligible,false), reverse=nativeEdges(eligible,true);
  return {status:"survey_reference_only",directionVerified:false,deckVerified:false,
    records:ids.size,counts,unconfirmed,toleranceFt,maxForwardErrorFt,order,codes,z,
    ...(options.tocayo && {westwardTocayo:westwardTocayo(forward,nativeEdges(streets,false),toleranceFt),tocayo:{
      eligibleStreets:streets.length,
      forwardContacts:tocayoContacts(forward,nativeEdges(streets,false),toleranceFt),
      reverseContacts:tocayoContacts(reverse,nativeEdges(streets,false),toleranceFt)
    }}),
    ...(options.westbound && {south5SharedExit:{
      forwardEntries:sharedExitEntries(forward,toleranceFt).length,
      reverseEntries:sharedExitEntries(reverse,toleranceFt).length
    }}),
    ...Object.fromEntries(Object.entries(studyMovements(options)).map(([name,movement])=>[name,{
      eligible:eligible.length,
      forwardSegments:connectorLength(forward,toleranceFt,movement),
      reverseSegments:connectorLength(reverse,toleranceFt,movement)
    }]))};
}

// A separate Caltrans inventory can identify drawings to look for. No
// geometry or Z values are requested and a structure name cannot grant a turn.
export function structureURL() {
  const url=new URL("https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/State_Highway_Bridges/FeatureServer/0/query");
  url.search=new URLSearchParams({where:"1=1",geometry:bounds.join(","),geometryType:"esriGeometryEnvelope",
    spatialRel:"esriSpatialRelIntersects",inSR:"4326",outFields:"BRIDGE,NAME,FAC",returnGeometry:"false",f:"json"});
  return url;
}

export function reviewStructures(input) {
  if (input?.error || input?.exceededTransferLimit || !Array.isArray(input?.features))
    throw Error("Incomplete Caltrans structure response");
  const seen=new Set(), candidates=[];
  for (const {attributes:a} of input.features) {
    if (![a?.BRIDGE,a?.NAME,a?.FAC].every(v=>typeof v==="string" && v.trim()))
      throw Error("Missing structure identification");
    const id=a.BRIDGE.trim().replace(/\s+/g," ");
    if (seen.has(id)) throw Error("Repeated structure identifier");
    seen.add(id);
    const name=a.NAME.trim().replace(/\s+/g," ");
    if (/^(?:[NS]5-[EW]905 CONNECTOR|[EW]905-[NS]5 CONNECTOR|ROUTE (?:905\/5|5\/905) SEPARATION)(?: |$)/.test(name))
      candidates.push({id,name,facility:a.FAC.trim()});
  }
  candidates.sort((a,b)=>a.id.localeCompare(b.id,"en"));
  return {status:"structure_references_only",records:seen.size,candidates,
    directionVerified:false,deckVerified:false,publicationRightsVerified:false};
}

export async function fetchSurvey(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(45000), redirect: "error" });
  if (!response.ok) throw Error("Survey request failed: " + response.status);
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
  const [file,mode,...extra] = process.argv.slice(2);
  const modes=["--native","--native-east","--native-905","--native-tocayo"];
  if (!file || extra.length || (mode!==undefined &&
      (file!=="--pilot" || mode!=="--trace" && mode!=="--structures" && !modes.includes(mode))))
    throw Error("Usage: node scripts/gis/review-interchange.mjs --pilot [--native | --native-east | --native-905 | --native-tocayo | --structures | --trace] | INPUT.geojson");
  if (mode==="--structures") {
    const report=reviewStructures(await fetchSurvey(structureURL()));
    console.log(JSON.stringify(report,null,2));
    if (!report.candidates.length) process.exitCode=1;
  } else if (file==="--pilot" && modes.includes(mode)) {
    const tocayo=mode==="--native-tocayo";
    const options={eastbound:mode!=="--native",westbound:mode==="--native-905" || tocayo,tocayo};
    const native=reviewNativeSurvey(await fetchSurvey(nativeSurveyURL(options)),options);
    console.log(JSON.stringify(native,null,2));
    if ((tocayo && (!native.tocayo.forwardContacts || native.tocayo.reverseContacts || !native.westwardTocayo.streetRecords)) ||
        native.order.forward!==native.records || native.unconfirmed || native.codes.unknown ||
        classes.some(c=>!native.counts[c]) || Object.keys(studyMovements(options)).some(name=>
          !native[name].forwardSegments || native[name].reverseSegments!==null)) process.exitCode=1;
  } else {
    const input = file === "--pilot" ? await fetchSurvey(surveyURL()) : JSON.parse(readFileSync(file, "utf8"));
    const report = reviewInterchange(input);
    if (mode === "--trace") {
      if (file !== "--pilot") throw Error("Only the public pilot can request adjoining roads");
      report.adjoining = report.openEnds.length
        ? traceOpenEnds(report.openEnds, await fetchSurvey(adjoiningURL(report.openEnds))) : [];
    }
    console.log(JSON.stringify(report, null, 2));
    if (report.issues.length || report.openEnds.length) process.exitCode = 1;
  }
}
