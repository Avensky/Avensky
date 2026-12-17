import catalog from "../../../../packages/dialogue-catalog/uri-prologue.v1.json" with { type: "json" };
import { type QuestPosition } from "./hubQuestModel.ts";

export const URI_ANCHOR = "quest-uri";
export const URI_TITLE = "A Place to Start";
export type UriHandoff = { id: string; player_id: string; started_at: number; expires_at: number; from: QuestPosition; to: QuestPosition };
export type UriView = {
  id: "borrowed_keys.uri"; career_id: string; world_id: number; revision: string; sequence: number; server_now: number;
  stage: "meet" | "loaned" | "finished" | "legacy";
  npc: { id: "uri"; position: QuestPosition; yaw: number; busy: boolean; owned: boolean; available_at: number };
  loan: { id: string; vehicle_id: string; lender: "uri"; issued_at: number; active: boolean; provenance: "shop_demonstrator" } | null;
  handoff: UriHandoff | null;
};
export type UriLineId = "uri.offer.001" | "uri.loan.001" | "uri.reminder.001" | "uri.finished.001" | "uri.legacy.001";
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const position = (value: unknown): value is QuestPosition => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length < 256;

export function decodeUriView(value: unknown, world: number | null | undefined, career: string | null | undefined): UriView | null {
  if (!record(value) || value.id !== "borrowed_keys.uri" || value.world_id !== world || value.career_id !== career ||
      !text(value.career_id) || !text(value.revision) || !Number.isSafeInteger(value.sequence) || Number(value.sequence) < 0 ||
      !Number.isFinite(value.server_now) || !["meet", "loaned", "finished", "legacy"].includes(String(value.stage)) || !record(value.npc)) return null;
  const npc = value.npc;
  if (npc.id !== "uri" || !position(npc.position) || !Number.isFinite(npc.yaw) || typeof npc.busy !== "boolean" ||
      typeof npc.owned !== "boolean" || !Number.isFinite(npc.available_at)) return null;
  if (value.loan !== null && (!record(value.loan) || !text(value.loan.id) || !text(value.loan.vehicle_id) || value.loan.lender !== "uri" ||
      !Number.isFinite(value.loan.issued_at) || typeof value.loan.active !== "boolean" || value.loan.provenance !== "shop_demonstrator")) return null;
  if (["loaned", "finished"].includes(String(value.stage)) && value.loan === null) return null;
  if (value.handoff !== null && (!record(value.handoff) || !text(value.handoff.id) || !text(value.handoff.player_id) ||
      !Number.isFinite(value.handoff.started_at) || !Number.isFinite(value.handoff.expires_at) || Number(value.handoff.expires_at) <= Number(value.handoff.started_at) ||
      !position(value.handoff.from) || !position(value.handoff.to))) return null;
  return value as UriView;
}

export function uriLine(id: UriLineId): string {
  return catalog.lines.find(line => line.id === id)?.text ?? "";
}
export function uriConversationLine(stage: UriView["stage"]): UriLineId {
  return stage === "meet" ? "uri.offer.001" : stage === "loaned" ? "uri.reminder.001" : stage === "finished" ? "uri.finished.001" : "uri.legacy.001";
}
export function uriAction(view: UriView, handedKeys = false) {
  if (handedKeys && !view.npc.owned) return { label: "Continue", action: "skip" };
  if (view.npc.busy && !view.npc.owned) return { label: "Uri is with another driver", action: null };
  if (!view.npc.owned) return { label: "Talk to Uri", action: "uri_talk" };
  return view.stage === "meet" ? { label: "Accept job and keys", action: "uri_accept" } : { label: "Finish talking", action: "uri_cancel" };
}
export function freshUriHandoff(previous: UriView | null, next: UriView) {
  return Boolean(previous && previous.world_id === next.world_id && previous.career_id === next.career_id &&
    previous.revision === next.revision &&
    next.handoff && next.handoff.id !== previous.handoff?.id && next.handoff.expires_at > next.server_now);
}

/** A small world-space gesture, never a vehicle grant or a movement controller. */
export function keyTossPosition(from: QuestPosition, to: QuestPosition, progress: number): QuestPosition {
  const t = Math.max(0, Math.min(1, progress));
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + Math.sin(t * Math.PI) * .65,
    from[2] + (to[2] - from[2]) * t];
}
