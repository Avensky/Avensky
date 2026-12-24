import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import test from "node:test";

const map = "binational_practice";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
function checkEntry(driver) {
  const view = driver.latest.get("social_state").data;
  const entry = view.worlds.find(w => w.id === view.regional_world_id);
  assert.ok(entry && entry.map === map && entry.listed && !entry.locked && entry.mode == null,
    "The normal Garage regional room is unavailable");
  return entry.id;
}
function checkSnapshot(packet, room, expected) {
  assert.equal(packet?.type, "map_snapshot");
  assert.equal(packet.world_id, room, "received a map from another room");
  assert.equal(packet.data.map_id, map);
  assert.equal(packet.data.map_revision, expected.normal_map_revision,
    "The normal room installed a different map revision");
}

// Exercise the contract without printing private positions or requiring game binaries in CI.
test("normal admission rejects a same-map editor room and stale map revision", () => {
  const expected = {normal_map_revision:"one"}, packet = {type:"map_snapshot",world_id:42,
    data:{map_id:map,map_revision:"one"}};
  checkSnapshot(packet,42,expected);
  assert.throws(() => checkSnapshot(packet,41,expected), /another room/);
  assert.throws(() => checkSnapshot(packet,42,{normal_map_revision:"old"}), /different map revision/);
  const world = {id:42,map,listed:true,locked:false,mode:null};
  const driver = {latest:new Map([["social_state",{data:{regional_world_id:42,worlds:[world]}}]])};
  assert.equal(checkEntry(driver),42);
  world.locked = true;
  assert.throws(() => checkEntry(driver),/unavailable/);
});

const configured = process.env.AVENSKY_HARBOR_RELEASE || process.env.AVENSKY_HARBOR_MANIFEST_SHA256;
test("two stock BRZs enter the normal Harbor Loop room and a returning driver keeps the revision", {
  skip: !configured && "Private release and regular staging-server executable required",
  timeout: 150000,
}, async () => {
  const {AVENSKY_TEST_GAME_BIN:binary, AVENSKY_HARBOR_RELEASE:path,
    AVENSKY_HARBOR_MANIFEST_SHA256:approved} = process.env;
  assert.ok(binary && path && /^[a-f0-9]{64}$/.test(approved), "supply the approved manifest and normal server");
  const bytes = await readFile(path);
  assert.equal(hash(bytes),approved,"unapproved release manifest");
  const {descriptor,revision} = JSON.parse(bytes);
  assert.equal(descriptor.map,map);
  assert.match(revision,/^[a-f0-9]{64}$/);
  assert.match(descriptor.normal_map_revision,/^[a-f0-9]{64}$/);
  assert.equal(descriptor.normal_map_revision,descriptor.sha256.normal_map);
  const {withDrivers,spawnGroundedPair} = await import("./driver-fixture.mjs");
  await withDrivers(async connect => {
    const first = await connect("HarborFirst","female");
    const second = await connect("HarborSecond","male");
    const room = checkEntry(first);
    assert.equal(checkEntry(second),room);
    await spawnGroundedPair([first,second],room,map);
    for(const driver of [first,second]) checkSnapshot(driver.latest.get("map_snapshot"),room,descriptor);
    const before = first.vehicle().position;
    await first.close();
    const back = await first.reconnect();
    assert.equal(back.latest.get("session_restored")?.reason,"PRESERVED");
    assert.equal(back.latest.get("welcome").room_id,room);
    checkSnapshot(back.latest.get("map_snapshot"),room,descriptor);
    await back.wait(p => p.type==="snapshot" && back.vehicle()?.wheels.filter(w=>w.grounded).length===4);
    assert.ok(Math.hypot(...back.vehicle().position.map((x,i)=>x-before[i]))<1,"returning BRZ moved");
  },75000);
});
