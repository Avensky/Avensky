/** Server-owned first-delivery state. This module only validates and presents it. */
export const INEZ_ANCHOR = "quest-inez";
export const SHIPMENT_ANCHOR = "quest-inez-shipment";
export const DELIVERY_TITLE = "First Delivery";
export const formatAvenBits = (amount: number): string => `${amount.toLocaleString()} AVB`;
export type QuestPosition = [number, number, number];
export type HubQuestView = {
  id: "borrowed_keys.q04";
  career_id: string;
  stage: "available" | "collect" | "deliver" | "complete";
  cash: number; // Persisted/network compatibility key; displayed as AvenBits (AVB).
  reward: number;
  world_id: number;
  revision: string;
  server_now: number;
  sequence: number;
  route_changed?: boolean;
  npc: { id: "inez"; position: QuestPosition; yaw: number; busy: boolean; owned: boolean; available_at: number };
  shipment: { position: QuestPosition; generation: number; available_at: number; available: boolean };
};

const position = (value: unknown): value is QuestPosition => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const natural = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function decodeHubQuest(value: unknown, world: number | null | undefined, career: string | null | undefined): HubQuestView | null {
  if (!record(value) || value.id !== "borrowed_keys.q04" || value.world_id !== world || value.career_id !== career ||
      typeof value.career_id !== "string" || !value.career_id || typeof value.revision !== "string" || !value.revision ||
      !["available", "collect", "deliver", "complete"].includes(String(value.stage)) ||
      !natural(value.cash) || !natural(value.reward) || !Number.isFinite(value.server_now) || !natural(value.sequence) ||
      (value.route_changed !== undefined && typeof value.route_changed !== "boolean") ||
      !record(value.npc) || !record(value.shipment)) return null;
  const { npc, shipment } = value;
  if (npc.id !== "inez" || !position(npc.position) || !Number.isFinite(npc.yaw) ||
      typeof npc.busy !== "boolean" || typeof npc.owned !== "boolean" || !Number.isFinite(npc.available_at) ||
      !position(shipment.position) || !natural(shipment.generation) || !Number.isFinite(shipment.available_at) ||
      typeof shipment.available !== "boolean") return null;
  return value as HubQuestView;
}

export function canReachQuest(feet: readonly number[], target: QuestPosition, radius = 2.5) {
  return Math.hypot(feet[0] - target[0], feet[2] - target[2]) <= radius && Math.abs(feet[1] - target[1]) < 1.25;
}

export function questObjective(view: HubQuestView): string {
  switch (view.stage) {
    case "available": return "Meet Inez at the parts shop.";
    case "collect": return view.route_changed ? "Route changed. Collect a replacement crate at the marked quay." : view.shipment.available ? "Collect the parts crate at the quay." : "Shipment taken. Wait for the next crate.";
    case "deliver": return "Bring the parts crate back to Inez.";
    case "complete": return "Delivery complete. Your first honest payday.";
  }
}

export function questDestination(view: HubQuestView): QuestPosition | null {
  return view.stage === "complete" ? null : view.stage === "collect" ? view.shipment.position : view.npc.position;
}

export function questAction(view: HubQuestView, anchor: string, meetUriFirst = false): { label: string; action: string | null } {
  if (anchor === SHIPMENT_ANCHOR) {
    if (!view.shipment.available) return { label: "Waiting for shipment", action: null };
    if (view.stage !== "collect") return { label: view.stage === "available" ? "Talk to Inez first" : "Quay shipment", action: null };
    return { label: "Collect parts", action: "quest_collect" };
  }
  if (anchor !== INEZ_ANCHOR) return { label: "", action: null };
  if (view.npc.busy && !view.npc.owned) return { label: "Inez is with another driver", action: null };
  if (!view.npc.owned) return { label: "Talk to Inez", action: "quest_talk" };
  if (meetUriFirst) return { label: "I'll speak to Uri", action: "quest_cancel" };
  if (view.stage === "available") return { label: "Accept delivery", action: "quest_accept" };
  if (view.stage === "deliver") return { label: "Hand over parts", action: "quest_deliver" };
  return { label: "Finish talking", action: "quest_cancel" };
}

export function questDialogue(view: HubQuestView): string {
  switch (view.stage) {
    case "available": return "A customer's car is waiting on a part. Bring the marked crate from the quay to my counter? Five hundred AvenBits for the delivery.";
    case "collect": return view.shipment.available ? "The marked crate is at the quay. I'll keep the kettle warm." : "Another driver got that shipment. There's another on its way. Take your time.";
    case "deliver": return "There it is. Set those parts down and we'll get that car moving again.";
    case "complete": return "You kept your word. That counts for a lot around here. Thanks for the help.";
  }
}

/** A delayed result must not roll back the shared state that arrived after it. */
type SequencedQuest = Pick<HubQuestView, "world_id" | "career_id" | "revision" | "sequence">;
export function newerQuest(current: SequencedQuest | null, next: SequencedQuest) {
  return !current || current.world_id !== next.world_id || current.career_id !== next.career_id ||
    next.sequence > current.sequence || next.sequence === current.sequence && next.revision === current.revision;
}

export type QuestMap = {
  map_id: string; map_revision?: string; cell: [number, number]; layout: { kind: string; origin?: [number, number] };
  authored_layout?: { objects: readonly { id: string; position: QuestPosition; yaw: number }[] };
};
export function questAnchorsMatch(revision: string, map: QuestMap | null | undefined, anchors: readonly { id: string; position: QuestPosition; yaw?: number }[]) {
  if (!map || map.map_id !== "harbor_gate" || map.map_revision !== revision || !map.layout || !map.cell) return false;
  const origin = map.layout.kind === "fixed_grid" ? map.layout.origin : [0, 0];
  if (!origin) return false;
  const offset = [origin[0] * map.cell[0], 0, origin[1] * map.cell[1]];
  const same = (local: QuestPosition, world: QuestPosition) => local.every((coordinate, index) => Math.abs(coordinate + offset[index] - world[index]) < .001);
  return anchors.every(anchor => {
    const object = map.authored_layout?.objects.find(object => object.id === anchor.id);
    return Boolean(object && same(object.position, anchor.position) && (anchor.yaw === undefined || Math.abs(object.yaw - anchor.yaw) < .001));
  });
}
export function questMatchesMap(view: HubQuestView, map: QuestMap | null | undefined) {
  return questAnchorsMatch(view.revision, map, [
    { id: INEZ_ANCHOR, position: view.npc.position, yaw: view.npc.yaw },
    { id: SHIPMENT_ANCHOR, position: view.shipment.position },
  ]);
}
