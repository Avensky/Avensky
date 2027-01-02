// Inspect production callers, including lazy imports, separately from fixtures.
// Run from any directory with node frontend/scripts/garage-ownership.mjs --audit.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../../", import.meta.url));
const verbose = process.argv.includes("--audit");
const imports = new Map();
const writes = new Map();
const owners = new Map();
const authority = new Map([
  ["world_join", "net/worldMembership.ts"],
  ["world_leave", "net/worldMembership.ts"],
  ["input", "net/inputSender.ts"],
  ["input template", "store/input/inputStore.ts"],
  ["spawn_request", "net/vehicleSpawn.ts"],
  ["staging_fleet_select", "net/fleetSelection.ts"],
  ["garage_departure_finish", "game/social/garageAdmission.ts"],
  ["hub_motion", "game/hub/hubControls.ts"],
  ["hub_interact", "game/hub/hubControls.ts"],
]);
const commands = new Map([
  ["hero_select", "net/socialClient.ts"], ["mode_cancel", "net/socialClient.ts"],
  ["rename", "net/socialClient.ts"], ["refresh", "net/socialClient.ts"],
  ["regional_installation_get", "net/regionalInstallation.ts"],
  ["roadside", "net/roadside.ts"], ["yard_reclaim", "game/hub/vehicleReclaim.ts"],
  ["social_request", "net/socialPacket.ts"],
]);
const senders = new Map();
const retired = new Set(["GameScene", "LoadingScreen", "SelectionScreen", "SelectionUI", "VehicleRotatingCamera", "DrivingHintDismiss",
  "createGarageSunlight", "installFleetDoor", "GarageDriveOverlay", "moveGarageCar", "setParkingInput",
  "parkingDriveInput", "GarageDepartureDrive", "GarageBoardingPerformance", "startGarageDepartureAudio"]);
const implementations = new Map();
const refs = new Map();
const lapHarness = "frontend/src/game/qa/stagingLap.mjs";
const protocol = /^(?:world_join|world_leave|spawn_request|garage_departure_finish|staging_fleet_select|hub_[\w_]+|vehicle_[\w_]+|parking_[\w_]+|input|player_input|change_vehicle_request|service_vehicle_request|regional_installation_get|roadside|yard_reclaim|hero_select|mode_cancel|editor_apply|social_request)$/;
const garage = /\b(?:useGarageParking|useGarageDrive|garageParking\w*|GarageParking\w*|GarageDrive\w*|garageDrive\w*|GarageDeparture\w*|garageDeparture\w*|garageBoarding|GarageBoarding\w*|GarageExitApron|boardGarageCar|[a-z]+ParkingInput|startGarageVehicle|driveIntoOpenWorld|launchGarageFleet|enterStagingFleet|moveGarageCar|GarageWorldReveal|garageBayMotion|garageFleetDoor|garageSunlight|approachBay|rearClearOfBays|GarageCarPose|garageParkingPose|LoadingScreen|GameScene|SelectionUI|SelectionScreen|DrivingHintDismiss|drivingHints|RotatingCamera|VehicleRotatingCamera|selection-wrapper|garage-boarding-shutter|garage-drive-controls)\b/g;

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
for (const [path, source] of sources("frontend/src", /\.[mc]?[jt]sx?$/)) {
  client++;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const dependencies = [];
  imports.set(path, dependencies);
  function visit(node) {
    // An archive can describe a diagnostic LapReport without importing
    // the driver. Follow only runtime edges, including lazy imports.
    const clause = ts.isImportDeclaration(node) ? node.importClause : undefined;
    const bindings = clause?.namedBindings;
    const typeOnly = clause?.isTypeOnly || ts.isExportDeclaration(node) && node.isTypeOnly ||
      (!clause?.name && bindings && ts.isNamedImports(bindings) && bindings.elements.length > 0 &&
        bindings.elements.every(item => item.isTypeOnly));
    const spec = ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
      ? typeOnly ? undefined : node.moduleSpecifier
      : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
        ? node.arguments[0] : undefined;
    if (spec && ts.isStringLiteralLike(spec) && spec.text.startsWith(".")) {
      dependencies.push(posix.join(posix.dirname(path), spec.text).replace(/\.[mc]?[jt]sx?$/, ""));
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
        /^(requestSocial|command|requestDispatch)$/.test(node.expression.text) && node.arguments.length &&
        ts.isStringLiteralLike(node.arguments[0])) {
      add(writes, node.arguments[0].text, path);
    }
    if (ts.isStringLiteralLike(node)) {
      if (protocol.test(node.text)) add(owners, node.text, path);
      // The staging lap fixture is an independent protocol client, reachable
      // only through its dedicated diagnostics screen.
      if (path === lapHarness) return;
      // The word input also names an HTML element and an event.
      let value = node;
      while (ts.isAsExpression(value.parent)) value = value.parent;
      const property = value.parent;
      const packet = ts.isPropertyAssignment(property) && property.initializer === value &&
        property.name.getText(file).replace(/["']/g, "") === "type";
      // The store initializes a neutral InputPacket. Only inputSender assembles
      // timed packets for the wire. Check both responsibilities independently.
      const template = node.text === "input" && packet && ts.findAncestor(node,
        parent => ts.isVariableDeclaration(parent) && parent.name.getText(file) === "inputRef");
      if (packet && !template && /^[a-z_]+$/.test(node.text)) add(writes, node.text, path);
      if (authority.has(node.text) && (node.text !== "input" || packet)) {
        const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
        add(senders, template ? "input template" : node.text, path + "#" + line);
      }
    }
    if (ts.isIdentifier(node) && retired.has(node.text)) {
      assert.fail(path + " reintroduces a retired gameplay component " + node.text);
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
  if (/\/tests?\/|(?:^|\/)tests?\.rs$|_tests?\.rs$/.test(path)) continue;
  for (const [, word] of source.matchAll(/"([a-z_]+)"/g)) {
    if (protocol.test(word)) add(owners, word, path);
  }
}
console.log("Scanned", client, "client and", server, "server sources");
function reachable(entry) {
  // Static reachability is diagnostic. Standalone previews, workers and
  // offline tools can legitimately have roots outside the game.
  const active = new Set([entry]);
  for (const path of active) for (const spec of imports.get(path) ?? []) {
    const resolved = [".ts", ".tsx", ".mts", ".mjs", ".js", ".jsx", "/index.ts", "/index.tsx"]
      .map(ext => spec + ext).find(name => imports.has(name));
    if (resolved) active.add(resolved);
  }
  return active;
}
if (verbose) {
  const active = reachable("frontend/src/main.tsx");
  console.log("Static reach from main", active.size);
  for (const path of imports.keys()) {
    if (!active.has(path)) console.log("outside", path);
  }
  for (const [key, sites] of [...writes].sort()) console.log("command", key, ...sites);
  for (const [key, sites] of [...owners].sort()) console.log("message", key, ...sites);
  for (const dir of ["frontend/tests", "frontend/scripts", "frontend/previews", ".github/workflows"]) {
    for (const [path, source] of sources(dir, /\.(?:[mc]?[jt]sx?|css|yml|html)$/)) {
      if (path.endsWith("/garage-ownership.mjs")) continue;
      for (const name of source.match(garage) ?? []) add(refs, path, name);
    }
  }
  for (const [path, names] of refs) console.log("consumer", path, ...names);
  for (const [body, sites] of implementations) {
    if (sites.size > 1) console.log("candidate", body.length, ...sites);
  }
}
for (const [message, owner] of authority) {
  const sites = [...(senders.get(message) ?? [])];
  assert.deepEqual(sites.map(site => site.split("#")[0]), ["frontend/src/" + owner],
    message + " must have one owner in " + owner + ". Found " + sites.join(", "));
  console.log(message, ...sites);
}
for (const [action, owner] of commands) {
  const paths = [...(writes.get(action) ?? [])];
  assert.deepEqual(paths, ["frontend/src/" + owner], action + " must be sent through " + owner);
  console.log(action, ...paths);
}
assert(!reachable("frontend/src/App.tsx").has(lapHarness), "The staging lap driver must stay outside normal gameplay.");
