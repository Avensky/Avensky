// Operator smoke for two dedicated, invited staging testers. All property calls
// are read-only. World admission and BRZ spawning use the ordinary game socket.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gameClient } from "./game-client.mjs";
import { cookieName } from "./game-bridge.mjs";

const origin = "https://staging.avensky.com";
const map = "binational_practice";
const sites = new Map([
  ["logan_home", "residence-logan-home-bay"],
  ["imperial_beach", "residence-imperial-beach-bay"],
]);

async function waitFor(driver, predicate, failure) {
  try {
    return await driver.wait(predicate, 15000);
  } catch {
    throw Error(failure);
  }
}

export async function normalArrival(driver) {
  const world = driver.latest.get("social_state")?.data.regional_world_id;
  if (!Number.isSafeInteger(world)) throw Error("The authenticated profile has no regional world.");
  const ticket = randomUUID();
  const joined = await driver.ok("world_join", { world_id: world, garage_departure: ticket });
  if (joined.world_id !== world || joined.map !== map) throw Error("Normal entry resolved to a different world.");
  let entered = false;
  try {
    const result = waitFor(driver, p => p.type === "spawn_ready" || p.type === "spawn_error", "No BRZ spawn acknowledgement.");
    driver.send({ type: "spawn_request", map, vehicle: "brz", mode: "sandbox" });
    const spawn = await result;
    if (spawn.type !== "spawn_ready" || spawn.vehicle !== "brz") throw Error("The regional BRZ spawn was declined.");
    await waitFor(driver, p => p.type === "snapshot"
      && driver.vehicle()?.wheels?.filter(w => w.grounded).length === 4, "The BRZ did not establish four-wheel contact.");
    entered = true;
  } finally {
    await driver.ok("garage_departure_finish", { world_id: world, garage_departure: ticket, entered });
  }
  return world;
}

// Only this caller's signed socket can request its parking record. A successful
// dry-run proves a possible native return at this instant, not a new title.
export async function inspect(driver, world, ownSite) {
  const other = [...sites.keys()].find(id => id !== ownSite);
  const identity = await driver.ok("regional_installation_get", { world_id: world });
  const parking = await driver.request("parking_get", { world_id: world, residence_id: ownSite });
  const cross = await driver.request("parking_get", { world_id: world, residence_id: other });
  return { identity, ownSite, parking: parking.ok ? parking.data.parking : null, crossDenied: cross.ok === false };
}

export function assess(pair, expected) {
  if (!/^[a-f0-9]{64}$/.test(expected.collision) || !/^[a-f0-9]{64}$/.test(expected.map))
    throw Error("Supply the two exact SHA-256 revisions from the candidate under test.");
  if (pair.length !== 2 || pair[0].ownSite === pair[1].ownSite || pair.some(p => !sites.has(p.ownSite)))
    throw Error("A separate approved tester is required for each of the two game homes.");
  const [a, b] = pair.map(p => p.identity);
  const distinct = Boolean(a.profile_id && b.profile_id && a.career_id && b.career_id
    && a.profile_id !== b.profile_id && a.career_id !== b.career_id);
  const sameRoom = Number.isSafeInteger(a.world_id) && a.world_id === b.world_id;
  const sameSource = typeof a.native?.source === "string" && a.native.source.length > 0
    && a.native.source === b.native?.source;
  const rows = pair.map(({ identity, ownSite, parking, crossDenied }) => {
    const physical = parking?.residences?.find(r => r.id === ownSite);
    const privateRoster = Array.isArray(parking?.residences)
      && parking.residences.every(r => !sites.has(r.id) || r.id === ownSite);
    const exact = identity.map === map && identity.map_revision === expected.map
      && identity.native?.collision_sha256 === expected.collision && identity.native.halted === false;
    const titledBay = Boolean(parking && parking.world_id === identity.world_id
      && parking.revision === identity.map_revision && parking.residence_id === ownSite && physical?.installed === true
      && physical.reserved === true && parking.bay?.id === sites.get(ownSite));
    const staleMain = identity.main_world_id !== identity.world_id;
    return {
      site: ownSite, loader: identity.native?.source ?? null, map_revision: identity.map_revision,
      collision_sha256: identity.native?.collision_sha256 ?? null, candidate_matches: exact,
      canonical_main_matches: !staleMain, reserved_installed_bay: titledBay,
      native_return_ready: parking?.return_ready === true, return_reason: parking?.return_reason ?? null,
      other_site_denied: crossDenied, exclusive_roster: privateRoster,
      passed: Boolean(exact && !staleMain && titledBay && parking?.return_ready === true && crossDenied && privateRoster),
    };
  });
  return { passed: distinct && sameRoom && sameSource && rows.every(r => r.passed),
    world_id: sameRoom ? a.world_id : null, distinct_profiles_and_careers: distinct, shared_loader: sameSource, sites: rows };
}

function testerCookie(raw) {
  const cookie = raw.trim();
  // Accept only the one tester cookie; a full HTTP header or another site's
  // credentials are never sent. Use the same origin as the production client.
  if (!cookie.startsWith(cookieName + "=") || !/^[A-Za-z0-9._~+/=-]+$/.test(cookie.slice(cookieName.length + 1)))
    throw Error("Expected the staging tester cookie in a dedicated private file.");
  return cookie;
}

async function connect(cookie) {
  const socket = new WebSocket("wss://staging.avensky.com/ws/", { headers: { Origin: origin, Cookie: cookie } });
  const driver = gameClient(socket);
  try {
    await waitFor(driver, packet => packet.type === "social_state" && packet.data?.regional_world_id != null, "No authenticated regional world was received.");
    return driver;
  } catch (err) {
    socket.close();
    throw err;
  }
}

async function main() {
  const [loganCookie, ibCookie, collision, mapRevision, ...extra] = process.argv.slice(2);
  if (extra.length || !loganCookie || !ibCookie || !collision || !mapRevision
      || !/^[a-f0-9]{64}$/.test(collision) || !/^[a-f0-9]{64}$/.test(mapRevision))
    throw Error("Usage: node regional-home-readiness.mjs LOGAN_COOKIE_FILE IB_COOKIE_FILE COLLISION_SHA256 MAP_SHA256");
  const drivers = [];
  try {
    const raw = await Promise.all([loganCookie, ibCookie].map(path => readFile(path, "utf8")));
    const cookies = raw.map(testerCookie);
    if (cookies[0] === cookies[1]) throw Error("Two dedicated tester sessions are required.");
    for (const cookie of cookies) drivers.push(await connect(cookie));
    const worlds = [];
    for (const driver of drivers) worlds.push(await normalArrival(driver));
    const receipts = await Promise.all(drivers.map((driver, i) => inspect(driver, worlds[i], [...sites.keys()][i])));
    const summary = assess(receipts, { collision, map: mapRevision });
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.passed) process.exitCode = 1;
  } finally {
    await Promise.all(drivers.map(driver => driver.close()));
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(err => { console.error(err.message); process.exitCode = 1; });
}
