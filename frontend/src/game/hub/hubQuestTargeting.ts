import { Box3, Vector3, type Ray } from "three";
import type { HubTarget } from "./hubStore";
import { canReachQuest, INEZ_ANCHOR, SHIPMENT_ANCHOR, type HubQuestView, type QuestPosition } from "./hubQuestModel.ts";
import { URI_ANCHOR, type UriView } from "./uriPrologueModel.ts";

export function questTarget(view: HubQuestView | null, anchor: string, feet: readonly number[], uri: UriView | null = null): HubTarget | null {
  if (anchor === URI_ANCHOR && uri) return { id: anchor, label: "Uri · Avensky Tech", kind: "quest", reachable: canReachQuest(feet, uri.npc.position) };
  if (!view) return null;
  if (anchor === INEZ_ANCHOR) return { id: anchor, label: "Inez · Parts shop", kind: "quest", reachable: canReachQuest(feet, view.npc.position) };
  if (anchor === SHIPMENT_ANCHOR) return { id: anchor, label: view.shipment.available ? "Quay shipment" : "Quay shipment · Next delivery pending", kind: "quest", reachable: canReachQuest(feet, view.shipment.position) };
  return null;
}

/** Two published anchors, not a per-frame raycast across the entire city. */
export function pickQuestTarget(ray: Ray, view: HubQuestView | null, feet: readonly number[], maxDistance = 12, uri: UriView | null = null) {
  let closest: { target: HubTarget; distance: number } | undefined;
  const targets: [string, QuestPosition, number][] = view ? [[INEZ_ANCHOR, view.npc.position, 2.4], [SHIPMENT_ANCHOR, view.shipment.position, .9]] : [];
  if (uri) targets.push([URI_ANCHOR, uri.npc.position, 2.4]);
  for (const [anchor, p, height] of targets) {
    const width = anchor === SHIPMENT_ANCHOR ? .6 : .8;
    const bounds = new Box3(new Vector3(p[0] - width, p[1], p[2] - width), new Vector3(p[0] + width, p[1] + height, p[2] + width));
    const point = ray.intersectBox(bounds, new Vector3());
    if (!point) continue;
    const distance = point.distanceTo(ray.origin);
    if (distance <= maxDistance && (!closest || distance < closest.distance)) closest = { target: questTarget(view, anchor, feet, uri)!, distance };
  }
  return closest;
}

export function nearbyQuestTarget(view: HubQuestView | null, feet: readonly number[], uri: UriView | null = null) {
  const anchors = view ? [INEZ_ANCHOR, SHIPMENT_ANCHOR].map(id => ({ target: questTarget(view, id, feet)!, position: id === INEZ_ANCHOR ? view.npc.position : view.shipment.position })) : [];
  if (uri) anchors.push({ target: questTarget(view, URI_ANCHOR, feet, uri)!, position: uri.npc.position });
  return anchors.filter(row => row.target.reachable).sort((a, b) => Math.hypot(feet[0] - a.position[0], feet[2] - a.position[2]) - Math.hypot(feet[0] - b.position[0], feet[2] - b.position[2]))[0]?.target;
}
