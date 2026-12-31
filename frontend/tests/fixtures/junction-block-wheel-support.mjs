// Static tire-center support along the saved Canyon T entry and return routes.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import {makeWorld} from "./threeCityCollisionWorld.mjs";
import {wheelTracks} from "./brz-wheel-tracks.mjs";

const layoutDigests = new Map([
  ["b75106a81b7ace8d4f36576e3c5b5b5da860f9f8", "0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9"],
  ["8dbc345e188866a0ff2a29cac7026fb4ea1f2923", "4b148f9371b1d8062c8401e473ee44dfaa2d96f058005a43e64d22d86304a309"],
  ["da26e5c6d9d873803ddd5d059845489946195c2a", "4b148f9371b1d8062c8401e473ee44dfaa2d96f058005a43e64d22d86304a309"],
]);
assert.ok(process.argv[2], "Supply the #547 checkout");
const cwd = resolve(process.argv[2]);
const git = (...args) => execFileSync("git",args,{cwd,encoding:"utf8"}).trim();
const target = git("rev-parse","HEAD");
assert.ok(layoutDigests.has(target), "expected a pinned Canyon T revision");
git("diff","--quiet","HEAD","--","frontend/src","frontend/tests/fixtures","packages");
const bytes = execFileSync(process.execPath,["frontend/tests/fixtures/junctionBlock.mjs"],{cwd});
const layoutSha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(layoutSha256,layoutDigests.get(target));
const {objects} = JSON.parse(bytes);
const load = file => import(pathToFileURL(resolve(cwd,"frontend/src/navigation/lanes",file)));
const {buildDrivingMap} = await load("drivingLanes.ts");
const {lanePath,routePoints} = await load("laneRoute.ts");
const map = buildDrivingMap(objects);
const direction = process.argv[3] ?? "inbound";
assert.ok(["inbound", "return"].includes(direction), "choose inbound or return");
const [start, socket, end] = direction === "return" ? [132, 77, 48] : [49, 76, 133];
const path = lanePath(map, {lane:start,t:.5}, {lane:end,t:.5});
assert.ok(path && path.includes(socket), "expected the directed south socket lane");
const names = path.map(id=>objects.find(o=>o.id===map.lanes[id].road).name);
for (const name of ["Yield entry 1","Circulating lane 1","Exit 1"]) assert.ok(names.includes(name),name);
function midpoint(lane) {
  const {start,end} = map.lanes[lane];
  return {x:(start.x+end.x)/2,y:(start.y+end.y)/2,z:(start.z+end.z)/2};
}
const points = routePoints(map,path,midpoint(start),midpoint(end));
const roadIds = new Set(path.map(id=>map.lanes[id].road));
const roads = objects.filter(o=>roadIds.has(o.id));
await RAPIER.init();
const pavement = makeWorld({objects:roads});
const authored = makeWorld({objects});
try {
  const spacingM = .001;
  const seamToleranceM = .005;
  const tracks = wheelTracks(points,pavement,authored,spacingM);
  console.log(JSON.stringify({target,layoutSha256,path,spacingM,seamToleranceM,tracks},null,2));
  assert.ok(Object.values(tracks).every(track=>track.rays>0 && track.missingDeck===0 && track.missingPavement===0),
    "a sampled tire center missed every routed road collider");
  assert.ok(Object.values(tracks).every(track=>track.maxAdjacentStepM<=seamToleranceM),
    "authored collider transition exceeds the 5 mm geometric seam tolerance");
} finally { authored.free(); pavement.free(); }
