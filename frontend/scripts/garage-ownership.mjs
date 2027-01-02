// Inspect production callers, including lazy imports, separately from fixtures.
// Run from any directory with node frontend/scripts/garage-ownership.mjs --audit.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../../", import.meta.url));
const verbose = process.argv.includes("--audit");
const owners = new Map();
const implementations = new Map();
const refs = new Map();
const protocol = /^(?:world_join|world_leave|spawn_request|garage_departure_finish|staging_fleet_select|hub_[\w_]+|vehicle_[\w_]+|parking_[\w_]+|input|player_input|change_vehicle)$/;
const garage = /\b(?:useGarageParking|useGarageDrive|garageParking\w*|GarageParking\w*|GarageDrive\w*|garageDrive\w*|GarageDeparture\w*|garageDeparture\w*|garageBoarding|GarageBoarding\w*|GarageExitApron|boardGarageCar|[a-z]+ParkingInput|startGarageVehicle|driveIntoOpenWorld|launchGarageFleet|enterStagingFleet|moveGarageCar|GarageWorldReveal|garageBayMotion|garage-boarding-shutter|garage-drive-controls)\b/g;

function add(table, key, site) {
  if (!table.has(key)) table.set(key, new Set());
  table.get(key).add(site);
}

function* sources(dir, extensions) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir + "/" + entry.name;
    if (entry.isDirectory()) yield* sources(path, extensions);
    else if (extensions.test(path)) yield [path, readFileSync(join(root, path), "utf8")];
  }
}

let client = 0, server = 0;
for (const [path, source] of sources("frontend/src", /\.tsx?$/)) {
  client++;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
  function visit(node) {
    if (ts.isStringLiteralLike(node) && protocol.test(node.text)) {
      add(owners, node.text, path);
    }
    if (verbose && ts.isFunctionLike(node) && node.body && ts.isBlock(node.body) &&
        node.body.end - node.body.pos >= 320) {
      const body = node.body.getText(file).replace(/\s+/g, " ");
      if (body.length >= 320) {
        const line = file.getLineAndCharacterOfPosition(node.body.pos).line + 1;
        add(implementations, body, path + "#" + line);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  if (verbose) for (const name of source.match(garage) ?? []) add(refs, path, name);
}
for (const [path, source] of sources("avenlab-server/src", /\.rs$/)) {
  server++;
  if (/\/tests?\/|_tests?\.rs$/.test(path)) continue;
  for (const [, word] of source.split("#[cfg(test)]")[0].matchAll(/"([a-z_]+)"/g)) {
    if (protocol.test(word)) add(owners, word, path);
  }
}
console.log("Scanned", client, "client and", server, "server sources");
for (const [key, sites] of [...owners].sort()) console.log("message", key, ...sites);
if (verbose) {
  for (const dir of ["frontend/tests", "frontend/scripts", "frontend/previews", ".github/workflows"]) {
    for (const [path, source] of sources(dir, /\.(?:[mc]?[jt]sx?|yml|html)$/)) {
      if (path.endsWith("/garage-ownership.mjs")) continue;
      for (const name of source.match(garage) ?? []) add(refs, path, name);
    }
  }
  for (const [path, names] of refs) console.log("consumer", path, ...names);
  for (const [body, sites] of implementations) {
    if (sites.size > 1) console.log("candidate", body.length, ...sites);
  }
}
