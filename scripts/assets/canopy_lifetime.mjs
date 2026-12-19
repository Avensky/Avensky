// Offline experiment only. Each group selects its own detail at a fixed eye.
// Compare per-component ownership with retaining immutable geometry until
// the last consumer releases it. Never pool instance buffers or materials.
import { pathToFileURL } from "node:url";
import { geographicTreeCanopy } from "../../frontend/src/worldBuilder/scene/geographicTreeCanopy.ts";
import { canopyCrossing } from "./canopy_crossing.mjs";
import { canopyBytes, canopyDigest } from "./portable_canopy_cost.mjs";
import lake from "../../avenlab-server/src/assets/blocks/lake_aster_colliders.json" with {type:"json"};
import city from "../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json" with {type:"json"};

export function replayCanopyGroups(groups, steps) {
  const active = new Map(), pool = new Map();
  let created = 0, disposed = 0;
  const frames = [];
  // A request belongs to one mount and one stand. Keep the owner identity
  // through unload so a late result cannot target a new mount at the same slot.
  const delivery = steps.some(([action]) => action === "request");
  const pending = new Map(), issued = new Set();
  const trackAtlas = steps.some(([action]) => action === "atlas");
  let atlas = "ready";
  function acquire(owner) {
    const {id,level,digest} = owner.stand;
    const key = JSON.stringify([id,level,digest]);
    if (!pool.has(key)) {
      const geometry = geographicTreeCanopy(id,level);
      geometry.addEventListener("dispose", () => {
        if (pool.has(key)) throw Error("Disposed a referenced canopy");
        disposed++;
      });
      pool.set(key, {geometry, refs:0, geometryBytes:canopyBytes(geometry)});
      created++;
    }
    pool.get(key).refs++;
    owner.key = key;
  }
  function drop(owner) {
    const {key} = owner;
    const entry = pool.get(key);
    if (--entry.refs === 0) {
      pool.delete(key);
      entry.geometry.dispose();
    }
    owner.key = null;
  }
  function release(group) {
    const owners = active.get(group);
    if (!owners) throw Error("Group not mounted: " + group);
    active.delete(group);
    for (const owner of owners) if (owner.key) drop(owner);
  }
  try {
    for (const [action,group,token,slot] of steps) {
      let stale = false;
      if (action === "atlas") {
        // Global dependency of PortableStand only. A failed or pending
        // atlas selects ScenicProps without cancelling model requests.
        if (!["pending","failed","ready"].includes(group)) throw Error("Invalid atlas state");
        atlas = group;
        for (const owners of active.values()) for (const owner of owners) {
          if (owner.served) continue;
          if (atlas === "ready" && !owner.key) acquire(owner);
          if (atlas !== "ready" && owner.key) drop(owner);
        }
      } else if (action === "load") {
        if (active.has(group) || !groups.get(group)?.length) throw Error("Invalid group load: " + group);
        const owners = [];
        active.set(group, owners);
        for (const stand of groups.get(group)) {
          const owner = {stand, key:null, served:false};
          owners.push(owner);
          if (atlas === "ready") acquire(owner);
        }
      } else if (action === "unload") release(group);
      else if (action === "request") {
        const owner = active.get(group)?.[slot];
        if (!Number.isSafeInteger(slot) || !owner || owner.served || typeof token !== "string" || !token || issued.has(token))
          throw Error("Invalid delivery request");
        issued.add(token);
        owner.latest = token;
        pending.set(token, {group, owner, slot});
      } else if (action === "ready" || action === "failed") {
        const request = pending.get(token);
        if (!request || request.group !== group) throw Error("Unmatched delivery callback");
        pending.delete(token);
        const {owner} = request;
        stale = active.get(group)?.[request.slot] !== owner || owner.latest !== token;
        if (!stale && action === "ready") {
          if (owner.key) drop(owner);
          owner.served = true;
        }
      } else throw Error("Unknown group event");
      let servedInstances = 0, placeholderInstances = 0, pendingInstances = 0;
      let componentBytes = 0, sharedBytes = 0, matrixBytes = 0, instances = 0;
      for (const owners of active.values()) for (const {key,stand,served,latest} of owners) {
        if (pending.has(latest)) pendingInstances += stand.instances;
        if (!key) {
          if (served) servedInstances += stand.instances;
          else placeholderInstances += stand.instances;
          continue;
        }
        const entry = pool.get(key);
        if (!entry || canopyDigest(entry.geometry) !== stand.digest || entry.geometryBytes !== stand.geometryBytes)
          throw Error("Resident canopy mismatch: " + stand.id);
        componentBytes += stand.geometryBytes;
        matrixBytes += stand.capacity * 64;
        instances += stand.instances;
      }
      for (const entry of pool.values()) sharedBytes += entry.geometryBytes;
      frames.push({action, ...(action === "atlas" ? {} : {group}),
        instances,matrixBytes,componentBytes,sharedBytes,created,disposed,
        ...(delivery ? {servedInstances,stale} : {}),
        ...(trackAtlas ? {atlas,placeholderInstances,pendingInstances} : {})});
    }
    if (active.size || pool.size || pending.size || created !== disposed) throw Error("Incomplete canopy teardown");
    return frames;
  } finally {
    for (const group of active.keys()) release(group);
  }
}

function splitGroups(objects, eye, mode) {
  const groups = new Map();
  for (const side of ["west","east"]) {
    const stands = [];
    const items = objects.filter(o => (o.position[0] < eye[0]) === (side === "west"));
    canopyCrossing(items, [eye], mode, stand => stands.push(stand));
    groups.set(side, stands);
  }
  return groups;
}

export function splitProbe(objects, eye, mode) {
  return replayCanopyGroups(splitGroups(objects, eye, mode), [
    ["load","west"], ["load","east"], ["unload","west"],
    ["load","west"], ["unload","east"], ["unload","west"]
  ]);
}

export function deliveryProbe(objects, eye, mode, outage = false) {
  const groups = splitGroups(objects, eye, mode);
  const east = groups.get("east"), west = groups.get("west");
  const same = (a,b) => a.id === b.id && a.level === b.level && a.digest === b.digest;
  const w = west.findIndex(a => east.some(b => same(a,b)));
  if (w < 0) throw Error("No shared fallback at probe");
  const e = east.findIndex(b => same(west[w],b));
  const {id,level} = west[w];
  const frames = replayCanopyGroups(groups, [
    ["load","west"], ["load","east"],
    ["request","west","first",w], ["request","east","neighbor",e],
    ["ready","west","first"],
    ...(outage ? [["atlas","failed"]] : []),
    ["failed","east","neighbor"],
    ["request","east","late",e], ["unload","east"], ["load","east"],
    ["request","east","retry",e], ["ready","east","retry"],
    ...(outage ? [["atlas","pending"], ["atlas","ready"]] : []),
    ["failed","east","late"],
    ["unload","west"], ["unload","east"]
  ]);
  return {id,level,westTier:west[w].tier,eastTier:east[e].tier,frames};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const outage = process.argv.includes("--atlas-outage");
  const probe = outage || process.argv.includes("--delivery") ? deliveryProbe : splitProbe;
  const report = {};
  for (const [map, eye] of [[lake,[192,6,4]], [city,[-480,2,-424]]]) {
    report[map.map_id] = Object.fromEntries(["desktop","touch","low"].map(mode =>
      [mode, probe(map.authored_layout.objects, eye, mode, outage)]));
  }
  console.log(JSON.stringify(report,null,2));
}
