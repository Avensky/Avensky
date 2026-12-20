// Run from an Avensky checkout containing the pinned main revision.
// The optional argument selects the editor checkout under review.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const source = "7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd";
const mapId = "binational_practice";
const streetId = "bin-barrio-approach-0";
const args = process.argv.slice(2);
const withStorage = args.includes("--storage");
const paths = args.filter(arg => arg !== "--storage");
assert.ok(paths.length <= 1, "usage: check-barrio-street-roundtrip.mjs [editor checkout] [--storage]");
const editor = resolve(paths[0] ?? ".");
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding:"utf8", maxBuffer:32*1024*1024 });
const read = path => JSON.parse(git(process.cwd(), "show", source + ":avenlab-server/src/assets/" + path));
const editorRevision = git(editor, "rev-parse", "HEAD").trim();
assert.equal(git(editor, "status", "--porcelain", "--", "frontend/src", "avenlab-server/src/assets").trim(), "");
const { layoutJSON, parseLayoutText, updatePiece } = await import(pathToFileURL(
  resolve(editor, "frontend/src/worldBuilder/document/layoutDocument.ts")).href);

const original = read("blocks/binational_practice_colliders.json").authored_layout;
const nav = read("navigation/binational_practice.json");
assert.equal(original.map_id, mapId);
assert.equal(nav.map_id, mapId);
const lanes = nav.lanes.flatMap((lane, index) => lane.road === streetId ? [index] : []);
assert.deepEqual(lanes, [4866,4867]);
assert.deepEqual(lanes.map(i => nav.lanes[i].next), [[4868],[4853,4857]]);
const roundTrip = doc => parseLayoutText(layoutJSON(doc), mapId);
const reopened = roundTrip(original);
assert.deepEqual(reopened, original);
const street = reopened.objects.find(object => object.id === streetId);
assert.equal(street.locked, false);
const label = street.name + " (review)";
const edited = roundTrip(updatePiece(reopened, streetId, {name:label}));
const expected = structuredClone(original);
expected.objects.find(object => object.id === streetId).name = label;
assert.deepEqual(edited, expected);
assert.deepEqual(roundTrip(updatePiece(edited, streetId, {name:street.name})), original);
const storage = withStorage
  ? await (await import("./check-barrio-street-save.mjs")).checkBarrioStreetSave(editor, original, streetId, expected)
  : undefined;
console.log(JSON.stringify({source, editorRevision, mapId, streetId, lanes, storage,
  objects:original.objects.length, spawns:original.spawns.length}, null, 2));
