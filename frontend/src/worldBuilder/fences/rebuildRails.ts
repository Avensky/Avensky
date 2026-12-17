import { parseLayout, partTransform, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { colliderBox } from "../generation/excavation.ts";
import { half, run } from "../generation/passParking.ts";
import { railCount, railObjects } from "./railRuns.ts";

const near = (a: number, b: number) => Math.abs(a - b) < .00001;
const matches = (a: V3, b: V3) => a.every((n, i) => near(n, b[i]));
const generated = (o: LayoutObject) => !o.locked && !o.destruction && !o.model && !o.road && !o.terrain && !o.vehicle;
function singleBox(o: LayoutObject) {
  const p = o.parts[0];
  return generated(o) && o.parts.length === 1 && p.shape === "box" && !p.rise && !p.color &&
    (p.solid ?? true) === o.solid && matches(p.size, [1, 1, 1]) && matches(p.position, [0, .5, 0]);
}

// The old scaled parapets sat outside the deck. Put the narrower replacement
// on the supporting slab, even when the entire district has been rotated.
function coastalSeat(o: LayoutObject, byId: Map<string, LayoutObject>): V3 | undefined {
  const cross = o.size[0] > o.size[2] ? 2 : 0, along = 2 - cross;
  const a = o.yaw * Math.PI/180;
  const [dx,dz] = cross === 2 ? [Math.sin(a),Math.cos(a)] : [Math.cos(a),-Math.sin(a)];
  for (const deck of byId.values()) {
    if (!deck.solid || (deck.piece !== "coastal-bridge" && deck.piece !== "coastal-land-bridge") ||
        !near(deck.yaw,o.yaw) || !near(deck.size[along],o.size[along])) continue;
    const [x,y,z] = deck.position;
    for (const side of [-1,1]) {
      const old = side*(deck.size[cross]+o.size[cross])/2;
      if (!matches(o.position,[x+dx*old,y+deck.size[1],z+dz*old])) continue;
      const inset = side*(deck.size[cross]-.4)/2;
      return [x+dx*inset,o.position[1],z+dz*inset];
    }
  }
}

// Match the generated geometry as well as the ID. A renamed custom wall,
// scaled parapet, signed core or full-height basement wall is not a rail.
function flatEdge(o: LayoutObject, byId: Map<string, LayoutObject>, changes: Map<string, LayoutObject>) {
  if (o.piece === "coastal-wall" && /(?:^|-)coast-\d+(?:-tile-0-0)?$/.test(o.id) && o.color === "#7d8994")
    return [.5, 1, 3].some(s =>
      (o.name === "Bridge parapet" && matches(o.size, [40*s, 1, 2*s/3])) ||
      (o.name === "Crossing parapet" && matches(o.size, [2*s/3, 1, 32*s])));
  if (o.piece === "overlook-parapet" && o.color === "#99a6a8" && o.id.endsWith(o.name)) {
    const key = o.id.match(/(?:^|-)overlook-(?:(?:north|south)-(edge|corner|turnout)|(sea-wall|hill-wall))$/);
    if (!key) return false;
    const sizes: Record<string, V3> = { edge: [.4,.85,24], corner: [15.2,.85,.4], turnout: [16,.85,.4],
      "sea-wall": [.4,.85,39.2], "hill-wall": [.4,.85,40] };
    return matches(o.size, sizes[key[1] ?? key[2]]);
  }
  if (o.piece !== "garage-parapet") return false;
  const key = o.id.match(/(?:^|-)park-[bp]\d+-(top|bottom|end|mouth-[WE]|edge-[WE])$/)?.[1];
  if (!key || !o.name.endsWith(" · " + key.replaceAll("-", " "))) return false;
  const core = byId.get(o.id.slice(0, -key.length) + "well-edge");
  if (core && (o.name.split(" · ")[0] !== core.name.split(" · ")[0] ||
      (!key.startsWith("edge") && o.color !== core.color))) return false;
  if (key === "top" || key === "bottom") return matches(o.size, [.4, 1.1, 10]);
  if (key === "end") return matches(o.size, [2*half, 1.08, .36]);
  if (key.startsWith("mouth")) return matches(o.size, [10-half, 1.04, .4]);
  if (!matches(o.size, [.28, 1.05, run+12]) || o.color !== "#b6b6ad") return false;
  // Move the painted band to the slab edge so a broken panel leaves air.
  // If either half of the pair was customized, leave both alone.
  const band = byId.get(o.id.slice(0, -key.length) + "band-" + key.at(-1));
  if (!band) return true;
  const a = o.yaw * Math.PI/180, dx = key === "edge-W" ? -.18 : .18;
  const [x,y,z] = o.position;
  if ((core && band.color !== core.color) || !singleBox(band) || band.solid || band.piece !== "garage-fascia" || band.yaw !== o.yaw ||
      band.name !== o.name.replace(" · edge ", " · band ") || !matches(band.size, [.12,.26,run+12]) ||
      !matches(band.position, [x + Math.cos(a)*dx, y+.73, z - Math.sin(a)*dx])) return false;
  const lip = key === "edge-W" ? .08 : -.08;
  changes.set(band.id, {...band, position: [x+Math.cos(a)*lip,y-.15,z-Math.sin(a)*lip]});
  return true;
}

// Old Overlook grades fused the two parapets to the road. Retain the
// original road ID, solid deck and paint, and extract only those two boxes.
function gradeEdges(o: LayoutObject) {
  if (o.piece !== "exchange-ramp" || !/(?:^|-)overlook-(north|south)-grade-\d+$/.test(o.id) ||
      !o.id.endsWith(o.name) || o.parts.length !== 4 || !near(o.size[2], 16)) return;
  const [deck,left,right,stripe] = o.parts, h = o.size[1];
  if (stripe.solid !== false || deck.solid === false || deck.shape !== "box" ||
      !matches(deck.size, [1,1,1]) || !matches(deck.position, [0,.5,0]) ||
      ![left,right].every((p,i) => p.shape === "box" && p.color === "#99a6a8" && p.solid !== false &&
        p.rise === deck.rise && matches(p.size, [1,.85/h,.025]) &&
        matches(p.position, [0,1+.425/h,i ? .4875 : -.4875]))) return;
  const rise = (deck.rise ?? 0) * h;
  // The longest grade climbs 16.5 m. Keep normalized rise within ±4
  // without stretching either the authored beam or its fitted panels.
  const height = Math.max(1.05, Math.abs(rise)/4);
  return [left,right].map((part,i) => {
    const [x,,z] = partTransform(o,part).position;
    const id = o.id.replace(/-grade-(\d+)$/, "-rail-$1-" + i);
    const rail = colliderBox(id, "highway-guardrail", [x,o.position[1]+h,z], [o.size[0],height,.4], "#9da9aa", o.yaw);
    rail.name = "Overlook guardrail";
    rail.parts[0].size[1] = 1.05/height;
    rail.parts[0].position[1] = .525/height;
    rail.parts[0].rise = rise/height;
    return rail;
  });
}

// Regional Drive originally placed a second collider 3 cm beside each
// measured shoulder. Only retire it when the actual fitted run covers it.
function redundant(o: LayoutObject, byId: Map<string, LayoutObject>) {
  const prefix = o.id.match(/^(.*)regional-bridge--?1$/)?.[1];
  if (prefix === undefined || o.piece !== "highway-guardrail" || !o.id.endsWith(o.name) ||
      !matches(o.size,[240,1.05,.4]) || o.color !== "#9da9aa") return false;
  const bridge = byId.get(prefix + "viaduct");
  if (!bridge?.solid || bridge.model?.asset !== "wb-bridgeset-bridge03" ||
      [...byId.keys()].some(id => id.startsWith(prefix + "river-rail-"))) return false;
  const fitted = railObjects([bridge]).filter(p => p.solid && p.destruction?.enabled);
  return railObjects([o]).every(p => fitted.some(q =>
    matches(p.size,q.size) && near(Math.sin((p.yaw-q.yaw)*Math.PI/180),0) &&
    Math.hypot(...p.position.map((v,i) => v-q.position[i])) < .04));
}

/** A single validating editor transaction, also used by the stock generators.
 * Keep compact parents in the file. Client and server already expand the
 * same independently damageable panels, including locally installed art. */
export function rebuildRails(source: WorldLayout) {
  const byId = new Map(source.objects.map(o => [o.id, o]));
  const changes = new Map<string, LayoutObject>(), additions = new Map<string, LayoutObject[]>();
  const dropped = new Set<string>(), runs: LayoutObject[] = [];
  for (const o of source.objects) {
    if (!o.solid || !generated(o)) continue;
    const edges = gradeEdges(o);
    if (edges) {
      if (edges.some(e => e.id.length > 96 || byId.has(e.id))) continue;
      changes.set(o.id, {...o, parts: [o.parts[0],o.parts[3]]});
      additions.set(o.id, edges);
      runs.push(...edges);
    } else if (singleBox(o)) {
      if (redundant(o, byId)) dropped.add(o.id);
      else if (flatEdge(o, byId, changes)) {
        const size: V3 = o.size[0] > o.size[2] ? [o.size[0],1.05,.4] : [.4,1.05,o.size[2]];
        const position = o.piece === "coastal-wall" ? coastalSeat(o,byId) : o.position;
        if (!position) continue;
        const edge = {...o, piece: "highway-guardrail", position, size, color: "#9da9aa"};
        changes.set(o.id, edge);
        runs.push(edge);
      }
    }
  }
  const objects = source.objects.flatMap(o => dropped.has(o.id) ? [] : [changes.get(o.id) ?? o, ...(additions.get(o.id) ?? [])]);
  const members = (id: string) => dropped.has(id) ? [] : [id, ...(additions.get(id)?.map(o => o.id) ?? [])];
  const groups = source.groups?.map(g => ({...g, objectIds: g.objectIds.flatMap(members)}));
  const doc = parseLayout({...source, objects, ...(groups && {groups})});
  return {doc, runs: runs.length, panels: railCount(runs), removed: dropped.size};
}
