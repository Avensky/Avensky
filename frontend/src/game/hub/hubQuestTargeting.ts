import { Box3, Vector3, type Ray } from "three";
import type { HubTarget } from "./hubStore";
import { canReachQuest, INEZ_ANCHOR, SHIPMENT_ANCHOR, type HubQuestView } from "./hubQuestModel.ts";

export function questTarget(view: HubQuestView, anchor: string, feet: readonly number[]): HubTarget | null {
  if (anchor === INEZ_ANCHOR) return { id: anchor, label: "Inez · Parts shop", kind: "quest", reachable: canReachQuest(feet, view.npc.position) };
  if (anchor === SHIPMENT_ANCHOR) return { id: anchor, label: view.shipment.available ? "Quay shipment" : "Quay shipment · Next delivery pending", kind: "quest", reachable: canReachQuest(feet, view.shipment.position) };
  return null;
}

/** Two published anchors, not a per-frame raycast across the entire city. */
export function pickQuestTarget(ray: Ray, view: HubQuestView, feet: readonly number[], maxDistance = 12) {
  let closest: { target: HubTarget; distance: number } | undefined;
  for (const [anchor, p, height] of [[INEZ_ANCHOR, view.npc.position, 2.4], [SHIPMENT_ANCHOR, view.shipment.position, .9]] as const) {
    const width = anchor === INEZ_ANCHOR ? .8 : .6;
    const bounds = new Box3(new Vector3(p[0] - width, p[1], p[2] - width), new Vector3(p[0] + width, p[1] + height, p[2] + width));
    const point = ray.intersectBox(bounds, new Vector3());
    if (!point) continue;
    const distance = point.distanceTo(ray.origin);
    if (distance <= maxDistance && (!closest || distance < closest.distance)) closest = { target: questTarget(view, anchor, feet)!, distance };
  }
  return closest;
}

export function nearbyQuestTarget(view: HubQuestView, feet: readonly number[]) {
  const anchors = [INEZ_ANCHOR, SHIPMENT_ANCHOR].map(id => ({ target: questTarget(view, id, feet)!, position: id === INEZ_ANCHOR ? view.npc.position : view.shipment.position }));
  return anchors.filter(row => row.target.reachable).sort((a, b) => Math.hypot(feet[0] - a.position[0], feet[2] - a.position[2]) - Math.hypot(feet[0] - b.position[0], feet[2] - b.position[2]))[0]?.target;
}
