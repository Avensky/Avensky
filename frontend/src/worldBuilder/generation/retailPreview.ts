import { dealerBuilding } from "./dealerBuildings.ts";
import { dealerPlans, displayPads, serviceBay } from "./dealerPlans.ts";
import { degrees, makePieceObject, parseLayoutText, pieceById, type LayoutScopeBounds, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { createScope } from "../document/layoutScopes.ts";
import { assembly, courtTemplate } from "./courtGeometry.ts";
import { regionalCourts } from "./regionalCourts.ts";
import { authoredSurfaceHeight } from "./authoredSurfaceHeight.ts";
import { oval } from "./dealerTrial.ts";
import type { RetailSite } from "./retailSites.ts";
import type { VehicleAssetId } from "../vehicles/vehicleCatalog.ts";

const scopeId = (site: RetailSite) => "study-" + site.id;

export function retailCenter(doc: WorldLayout, site: RetailSite) {
  const bounds = doc.groups?.find(group => group.id === scopeId(site))?.bounds;
  return bounds ? { x: (bounds.min[0] + bounds.max[0]) / 2, z: (bounds.min[2] + bounds.max[2]) / 2 }
    : { x: site.x, z: site.z };
}

export function displayCar(car: VehicleAssetId, id: string, x: number, z: number, yaw: number) {
  const piece = pieceById("vehicle-" + car);
  if (!piece?.vehicle) throw Error("This car is unavailable.");
  const item = makePieceObject(piece, id, piece.label, [x, .04, z], yaw);
  // The default lot camera sits beyond the ordinary parked-car range.
  // Four foreground models fit the editor budget. Respect low detail.
  item.vehicle = { ...piece.vehicle, lod: "full" };
  return item;
}

function showroom(site: RetailSite, choice: VehicleAssetId, moving: boolean) {
  if (!site.stock.includes(choice)) throw Error("Select an offer from this lot.");
  const lot = assembly("forecourt", site.name, "forecourt", [0, -.24, 0], [60, 6, 48], site.color);
  const box = lot.box;
  box(0, 0, 0, 60, .24, 48, "#3b464c");
  box(0, .24, 0, 26, .04, 15, "#e6dfcf");
  box(0, .28, -6, 25, 4.5, .4, "#244452");
  box(0, 4.78, -3.5, 26, .6, 7, site.color);
  for (const side of [-1, 1]) {
    box(12.5 * side, .28, -.45, .4, 4.5, .4, "#d7cabc");
    box(0, .24, 17 + side * 3, 10, .04, .22, "#ffc854", false);
    box(side * 5, .24, 17, .22, .04, 6, "#ffc854", false);
  }
  // Keep the middle of the apron clear. Three blue gates precede the
  // return box. Each dash is aligned to the demonstration path.
  const objects = [lot.item];
  for (let step = 0; step < 36; step++) {
    const { x, z, yaw } = oval(step * Math.PI / 18);
    if (step < 2 || step > 34) continue;
    const gate = step % 9 === 0;
    const stripe = assembly("line-" + step, gate ? "Trial gate" : "Lane stripe", "marking",
      [x, 0, z], [gate ? 6 : .17, .03, gate ? .4 : 1.9], gate ? "#66dded" : "#d8e0de", yaw * 180 / Math.PI);
    stripe.box(0, 0, 0, stripe.item.size[0], .03, stripe.item.size[2], stripe.item.color, false);
    stripe.item.solid = false;
    objects.push(stripe.item);
  }
  site.stock.forEach((id, i) => {
    const x = (i - 1.5) * 6;
    if (!moving || choice !== id) objects.push(displayCar(id, "display-" + id, x, 3.6, -18));
    box(x, .28, 6.8, 4, .04, .45, id === choice ? "#f9ae30" : site.color, false);
  });
  return objects;
}

export type BuildingStudy = { design: string; service: boolean };

function dealership(site: RetailSite, choice: VehicleAssetId, study: BuildingStudy) {
  if (!site.stock.includes(choice)) throw Error("Select an offer from this lot.");
  const pieces = dealerBuilding(study.design);
  let next = 1;
  for (const car of site.stock) {
    const selected = car === choice;
    const pad = selected && study.service ? { ...serviceBay, yaw: 180, y: .06 }
      : displayPads[selected ? 0 : next++];
    const display = displayCar(car, "display-" + car, pad.x, pad.z, pad.yaw);
    display.position[1] = pad.y;
    pieces.push(display);
  }
  return pieces;
}

export function regionalPreview(doc: WorldLayout, site: RetailSite, x: number, z: number,
  choice: VehicleAssetId | undefined, moving = false, study?: BuildingStudy) {
  if (doc.map_id !== "binational_practice" || ![x, z].every(Number.isFinite)) {
    throw Error("Choose a position on the San Diego–Baja map.");
  }
  const a = site.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const dx = (Math.abs(c) * site.width + Math.abs(s) * site.depth) / 2;
  const dz = (Math.abs(s) * site.width + Math.abs(c) * site.depth) / 2;
  // The surface here is ungraded. Lift only the review copy to avoid
  // clipping the uphill shops. Never use the preview height for a road.
  const heights: number[] = [];
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const u = i * site.width / 4, v = j * site.depth / 4;
    const y = authoredSurfaceHeight(doc.objects, x + c*u + s*v, z - s*u + c*v);
    if (y === undefined || !Number.isFinite(y)) throw Error("The whole footprint needs mapped ground.");
    heights.push(y);
  }
  const low = Math.min(...heights), high = Math.max(...heights);
  const y = high + .3;
  const mall = site.id === "sd-chula-vista-center";
  // The assisted driving exercise and the full building are alternate views.
  // Never put a facade, a plinth or a repair stop on the driving line.
  if (study && (moving || mall)) throw Error("Show the dealer study separately from the course or mall.");
  const template = mall ? courtTemplate(regionalCourts.find(entry => entry.id === site.id)!).objects
    : study ? dealership(site, choice!, study) : showroom(site, choice!, moving);
  const addedPieces = template.map(item => {
    const [u, dy, localZ] = item.position, v = localZ - (mall ? 14 : 0);
    const position: V3 = [x + u*c + v*s, y + dy, z - u*s + v*c];
    return { ...item, id: scopeId(site) + "-" + item.id, position, yaw: degrees(site.yaw + item.yaw) };
  });
  const height = study ? dealerPlans.find(p => p.site === study.design)!.height + .2 : mall ? 10.8 : 6;
  const bounds: LayoutScopeBounds = { min: [x-dx, low, z-dz], max: [x+dx, y+height, z+dz] };
  return { addedPieces, bounds, low, high, center: [x, y, z] as V3 };
}

// A reservation is an empty editor scope. Accept only this tool's empty
// district, never replace another user's members or a nested project.
export function reserveRetailSite(doc: WorldLayout, site: RetailSite, bounds: LayoutScopeBounds) {
  if (doc.map_id !== "binational_practice") throw Error("Wrong region.");
  const id = scopeId(site);
  const existing = doc.groups?.find(group => group.id === id);
  if (existing && (!existing.bounds || existing.name !== site.name + " · proposed" || existing.kind !== "district" || existing.objectIds.length ||
    doc.groups?.some(group => group.parentId === id))) throw Error("This district already contains work.");
  const next = existing ? { ...doc, groups: doc.groups?.map(g => g.id === id ? { ...g, bounds } : g) }
    : createScope(doc, { id, name: site.name + " · proposed", parentId: null, kind: "district", bounds });
  return parseLayoutText(JSON.stringify(next), doc.map_id);
}
