import { buildDrivingMap } from "../../navigation/lanes/drivingLanes.ts";
import { parseLayout, type WorldLayout } from "../document/layoutDocument.ts";
import { mapExport } from "../document/mapDocument.ts";
import { validateValley, type ValleyRecipe } from "../document/valleyProfile.ts";
import { riverValley, valleyMap } from "./riverValley.ts";

const same = (a:unknown,b:unknown) => JSON.stringify(a)===JSON.stringify(b);

/** Compare against the last applied recipe, never against a fresh default.
 * Unaffected hand edits and group membership stay exactly as authored. */
export function reviewValley(base: WorldLayout, recipe: ValleyRecipe, separate=false) {
  validateValley(recipe);
  // Only an explicit Review / Apply upgrades older scenery. The old recipe
  // below still regenerates its exact baseline for the manual-edit guard.
  const target = riverValley({...recipe, scenery:2});
  let doc = target;
  const changed = new Set<string>();
  if (base.valley && !separate) {
    if (base.map_id!==target.map_id || base.ground!==false || base.repeat!==false || base.base!=="replace")
      throw Error("River editing requires a finite Coastal District draft with Support ground off.");
    const original = riverValley(base.valley);
    const current = new Map(base.objects.map(o=>[o.id,o]));
    const previous = new Map(original.objects.map(o=>[o.id,o]));
    const next = new Map(target.objects.map(o=>[o.id,o]));
    for (const id of new Set([...previous.keys(),...next.keys()])) {
      const before = previous.get(id), after = next.get(id), actual = current.get(id);
      if (same(before,after)) continue;
      if (!same(before,actual)) throw Error((actual?.name ?? before?.name ?? id)+
        " was edited, locked or removed. Restore that piece or create a separate valley.");
      changed.add(id);
    }
    const objects = base.objects.flatMap(o=>changed.has(o.id) ? (next.get(o.id) ?? []) : o);
    const added = target.objects.filter(o=>!previous.has(o.id));
    const groups = base.groups?.map(g => {
      const generated = target.groups?.find(t=>t.id===g.id);
      const members = generated?.objectIds.filter(id=>!previous.has(id)) ?? [];
      return {...g,objectIds:g.objectIds.filter(id=>!changed.has(id)||next.has(id)).concat(members)};
    });
    const spawns = base.spawns?.map(p=>{
      const before = original.spawns?.find(o=>o.id===p.id);
      const after = target.spawns?.find(o=>o.id===p.id);
      return after && same(before,p) ? after : p;
    });
    doc = parseLayout({...base,objects:objects.concat(added),groups,spawns,valley:target.valley});
  } else {
    for (const o of target.objects) changed.add(o.id);
  }
  if (doc.objects.length>2048 || new TextEncoder().encode(mapExport(valleyMap(doc))).length>2*1024*1024)
    throw Error("This valley exceeds the live editor budget. Remove extra pieces and try again.");
  const {lanes} = buildDrivingMap(doc.objects);
  const route = lanes.filter(l=>l.road.startsWith("vale-road-"));
  // Check each connection, including joins between the four excavation batches.
  for (let n=0;n<96;n++) {
    const pair = route.filter(l=>l.road==="vale-road-"+n);
    const connected = new Set(pair.flatMap(l=>l.next.map(j=>lanes[j].road)));
    if (pair.length!==2 || (n>0 && !connected.has("vale-road-"+(n-1))) ||
        (n<95 && !connected.has("vale-road-"+(n+1))))
      throw Error("Valley road "+(n+1)+" is blocked or disconnected. Soften the bend or clear the road.");
  }
  const count = (prefix:string) => [...changed].filter(id=>id.startsWith(prefix)).length;
  const reaches = [...changed].filter(id=>id.startsWith("vale-sector-")).map(id=>Number(id.split("-").at(-1)));
  return {base,doc,reaches,fresh:!base.valley || separate,changed:changed.size,roads:count("vale-road-"),water:count("vale-water-"),
    sectors:count("vale-sector-"),lanes:route.length};
}
