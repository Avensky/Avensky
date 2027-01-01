// Offline Node 24 entry for a single carriageway. The measured control pack is external.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { bayLaneProfiles } from "./src/worldBuilder/roads/bayLaneProfiles.ts";

// Hash of JSON.stringify(travel-ordered [x,z] points) from the two registered
// 2025 San Diego County TIGER bridge chains in scripts/gis/logan-census.py.
const censusTrace = {
  westbound: "5c0147dcba3896c9cae1f5fd0aea585bd475c4af215b3969f83eb8a19e1d88fc",
  eastbound: "4786355492deec449f2c9dc5b27e8adf5e13aa76ae76553ba7edd3c34246f570",
};
const pair = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

export function gradedGuide(trace, keys, offsetM) {
  if (!Number.isFinite(offsetM)) throw Error("Supply the signed NAVD88-to-game offset in metres.");
  if (!Array.isArray(trace) || trace.length < 2 || !trace.every(pair)) throw Error("Invalid bridge trace.");
  if (!Array.isArray(keys) || keys.length < 2 || !keys.every(pair) || keys[0][0] !== 0)
    throw Error("Invalid bridge grade controls.");
  const bends = [0];
  for (let i=1; i<trace.length; i++) {
    const distance = Math.hypot(trace[i][0]-trace[i-1][0], trace[i][1]-trace[i-1][1]);
    if (!Number.isFinite(distance) || distance < .01) throw Error("Invalid bridge trace spacing.");
    bends.push(bends[i-1]+distance);
  }
  const lengthM = bends.at(-1);
  // The extracted controls record stations to the nearest millimetre.
  if (Math.abs(keys.at(-1)[0]-lengthM) > .00051) throw Error("Grade controls must reach this carriageway endpoint.");
  const heights = keys.map(p => p[1]+offsetM);
  if (!heights.every(Number.isFinite)) throw Error("Invalid game elevation.");
  const anchors = keys.map(p => p[0]);
  anchors[anchors.length-1] = lengthM;
  let maxGradePct = 0;
  for (let i=1; i<anchors.length; i++) {
    if (keys[i][0] <= keys[i-1][0] || anchors[i] <= anchors[i-1]) throw Error("Grade stations must increase.");
    const percent = 100*Math.abs(heights[i]-heights[i-1])/(anchors[i]-anchors[i-1]);
    if (!Number.isFinite(percent)) throw Error("Invalid bridge grade.");
    maxGradePct = Math.max(maxGradePct,percent);
  }
  // Keep each horizontal bend and each surveyed grade break. The road
  // generator needs at least 1 cm between vertices on an individual strip.
  const stationsM = [...new Set([...bends,...anchors])].sort((a,b)=>a-b);
  let bend = 1, anchor = 1;
  const guide = stationsM.map((s,i) => {
    if (i && s-stationsM[i-1] < .01) throw Error("Bridge controls yield two vertices less than 1 cm apart.");
    while (s > bends[bend]) bend++;
    while (s > anchors[anchor]) anchor++;
    const t = (s-bends[bend-1])/(bends[bend]-bends[bend-1]);
    const u = (s-anchors[anchor-1])/(anchors[anchor]-anchors[anchor-1]);
    const xy = s===bends[bend] ? trace[bend] : trace[bend-1].map((v,j)=>v+t*(trace[bend][j]-v));
    const y = s===anchors[anchor] ? heights[anchor] : heights[anchor-1]+u*(heights[anchor]-heights[anchor-1]);
    return [xy[0],y,xy[1]];
  });
  return {guide,stationsM,lengthM,maxGradePct};
}

export function buildSurveyedBridge(pack, direction, offsetM) {
  if (!Object.hasOwn(censusTrace,direction)) throw Error("Select westbound or eastbound.");
  if (pack?.schemaVersion!==1 || pack.horizontalCrs!=="EPSG:6340" ||
      pack.verticalCrs!=="EPSG:5703" || pack.geoid!=="GEOID18") throw Error("Check the bridge control pack datum.");
  const survey = pack.profiles?.[direction];
  if (survey?.direction!==direction || !Array.isArray(survey.trace)) throw Error("Missing carriageway controls.");
  const sha = createHash("sha256").update(JSON.stringify(survey.trace)).digest("hex");
  if (sha!==censusTrace[direction] || sha!==survey.traceSha256) throw Error("Carriageway trace does not match the survey.");
  const {guide,stationsM,lengthM,maxGradePct} = gradedGuide(survey.trace,survey.gradeKeys,offsetM);
  const reverse = direction==="westbound", profile = bayLaneProfiles.coronado;
  const section = {name:"Coronado Bridge",profile:"coronado",reverse,lane:0,
    lanes:reverse ? profile.backward : profile.forward, opposing:reverse ? profile.forward : profile.backward,
    guide,stationsM,startM:0,lengthM};
  return {approach:direction,traceSha256:sha,verticalCrs:pack.verticalCrs,geoid:pack.geoid,
    navd88ToGameOffsetM:offsetM,sections:[section],lengthM,maxGradePct};
}

const usage = "node build-surveyed-bridge.mjs <westbound|eastbound> <controls.json> --offset-m <signed metres>";
if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length===1 && args[0]==="--help") console.log(usage);
  else {
    const [direction, file, option, value] = args;
    if (args.length!==4 || option!=="--offset-m" || !value.trim() || !Number.isFinite(Number(value))) throw Error(usage);
    const pack = JSON.parse(await readFile(file,"utf8"));
    console.log(JSON.stringify(buildSurveyedBridge(pack,direction,Number(value))));
  }
}
