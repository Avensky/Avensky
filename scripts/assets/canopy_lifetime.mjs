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
  function release(group) {
    const owners = active.get(group);
    if (!owners) throw Error("Group not mounted: " + group);
    active.delete(group);
    for (const {key} of owners) {
      const entry = pool.get(key);
      if (--entry.refs === 0) {
        pool.delete(key);
        entry.geometry.dispose();
      }
    }
  }
  try {
    for (const [action,group] of steps) {
      if (action === "load") {
        if (active.has(group) || !groups.get(group)?.length) throw Error("Invalid group load: " + group);
        const owners = [];
        active.set(group, owners);
        for (const stand of groups.get(group)) {
          const {id,level,digest} = stand;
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
          owners.push({key,stand});
        }
      } else if (action === "unload") release(group);
      else throw Error("Unknown group event");
      let componentBytes = 0, sharedBytes = 0, matrixBytes = 0, instances = 0;
      for (const owners of active.values()) for (const {key,stand} of owners) {
        const entry = pool.get(key);
        if (!entry || canopyDigest(entry.geometry) !== stand.digest || entry.geometryBytes !== stand.geometryBytes)
          throw Error("Resident canopy mismatch: " + stand.id);
        componentBytes += stand.geometryBytes;
        matrixBytes += stand.capacity * 64;
        instances += stand.instances;
      }
      for (const entry of pool.values()) sharedBytes += entry.geometryBytes;
      frames.push({action,group,instances,matrixBytes,componentBytes,sharedBytes,created,disposed});
    }
    if (active.size || pool.size || created !== disposed) throw Error("Incomplete canopy teardown");
    return frames;
  } finally {
    for (const group of active.keys()) release(group);
  }
}

export function splitProbe(objects, eye, mode) {
  const groups = new Map();
  for (const side of ["west","east"]) {
    const stands = [];
    const items = objects.filter(o => (o.position[0] < eye[0]) === (side === "west"));
    canopyCrossing(items, [eye], mode, stand => stands.push(stand));
    groups.set(side, stands);
  }
  return replayCanopyGroups(groups, [
    ["load","west"], ["load","east"], ["unload","west"],
    ["load","west"], ["unload","east"], ["unload","west"]
  ]);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const report = {};
  for (const [map, eye] of [[lake,[192,6,4]], [city,[-480,2,-424]]]) {
    report[map.map_id] = Object.fromEntries(["desktop","touch","low"].map(mode =>
      [mode, splitProbe(map.authored_layout.objects, eye, mode)]));
  }
  console.log(JSON.stringify(report,null,2));
}
