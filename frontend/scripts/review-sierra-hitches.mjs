// Feed AVENSKY_TOW_TRACE=1 rescue tests on stdin. Use the stock model in
// chassis space. This measures the shell, not a named or animated hook.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Group } from "three";
import { measureHitch } from "./measure-hitch.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { measureVisualReference, solveVisualAlignment } from "../src/vehicles/tools/visualAlignment.ts";
import { loadVehicleGeometry } from "./load-vehicle-geometry.mjs";

const samples = readFileSync(0,"utf8").split("\n")
  .filter(line=>line.startsWith("SIERRA_HITCH "))
  .map(line=>JSON.parse(line.slice("SIERRA_HITCH ".length)));
const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
for (const {chassis_offset,endpoint} of samples) {
  assert.ok(vector(chassis_offset) && vector(endpoint) && endpoint[2] !== 0);
  assert.deepEqual(chassis_offset,samples[0].chassis_offset);
}
assert.deepEqual([...new Set(samples.map(s=>Math.sign(s.endpoint[2])))].sort(),[-1,1],
  "Expected both front and rear Sierra packets");

const path = new URL("../public"+vehicleModelUrl("sierra"),import.meta.url);
const stock = readFileSync(path);
const pointer = /^version https:\/\/git-lfs.github.com\/spec\/v1\noid sha256:([a-f0-9]{64})/m
  .exec(stock.subarray(0,150).toString());
const args = process.argv.slice(2).filter(arg=>arg!=="--strict");
assert.ok(args.length<=1,"Expected at most one stock model path");
const bytes = args.length ? readFileSync(args[0]) : stock;
const sha256 = createHash("sha256").update(bytes).digest("hex");
const expected = pointer?.[1] ?? createHash("sha256").update(stock).digest("hex");
assert.equal(sha256,expected,"Supply the matching stock Sierra model");
const { scene } = await loadVehicleGeometry(bytes);
const frame = new Group();
frame.add(scene);
const reference = measureVisualReference(frame,scene,[]);
assert.equal(reference.method,"chassis-anchor");
const alignment = solveVisualAlignment(reference,samples[0]);
scene.position.fromArray(alignment.offset);
frame.updateMatrixWorld(true);
const chassis = scene.getObjectByName("CHASSIS");
assert.ok(chassis);
const named = [];
chassis.traverse(object=>{
  if (/hook|hitch|winch|tow/i.test(object.name)) named.push(object.name);
});

const results = [-1,1].map(sign=>{
  const group = samples.filter(s=>Math.sign(s.endpoint[2])===sign);
  for (const row of group) assert.deepEqual(row.endpoint,group[0].endpoint);
  return {side:sign<0 ? "rear" : "front", packets:group.length, ...measureHitch(chassis,group[0].endpoint)};
});
console.log(JSON.stringify({sha256,named,offset:alignment.offset,results},null,2));
// Strict mode asks whether the chassis reaches each endpoint on the cable axis.
if (process.argv.includes("--strict") && results.some(r=>r.outwardShellDeltaM < 0)) process.exitCode=1;
