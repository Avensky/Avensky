import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };
import type { StormEvent } from "./stormEvent.ts";

const results = {
  survived: "Hurricane survived · All clear",
  disabled: "Trial ended · Vehicle unavailable",
  missed: "Trial ended · Bay hold incomplete",
  left: "Trial ended · Left free drive",
} as const;

export type Progress = {
  registered: boolean;
  held_ms: number;
  escaped?: boolean;
  confirming: boolean;
  result: keyof typeof results | null;
};

export function readProgress(id: string, response: Record<string, unknown>): Progress {
  const r = response as Progress & { event_id: string };
  if (r.event_id !== id || typeof r.registered !== "boolean" ||
      !Number.isSafeInteger(r.held_ms) || r.held_ms < 0 || r.held_ms > 10000 ||
      typeof r.confirming !== "boolean" || (r.escaped !== undefined && typeof r.escaped !== "boolean") ||
      (r.result !== null && (typeof r.result !== "string" || !Object.hasOwn(results, r.result) || !r.registered))) {
    throw new Error("Refresh the storm bulletin.");
  }
  return { registered: r.registered, escaped: r.escaped, held_ms: r.held_ms, confirming: r.confirming, result: r.result };
}

export function trialLine(event: StormEvent, state: Progress | undefined, seconds: number) {
  if (!state?.registered) return "";
  if (event.escape) {
    if (state.result === "survived") return "Tornado survived · All clear";
    if (state.result === "missed") return "Trial ended · Exit not cleared";
    if (state.result) return results[state.result];
    if (state.confirming || event.phase === "all_clear") return "Confirming your result…";
    if (state.escaped) return "Exit cleared · Stay off the strip";
    if (event.phase === "lifting") return "Checking your exit…";
    const remaining = Math.max(0, Math.ceil(event.registration_ends_at + cycle.tornado.crossingSeconds - seconds));
    return "Drive through either mint gate · " + remaining + "s";
  }
  if (!event.refuge) return "";
  if (state.result) return results[state.result];
  if (state.confirming || event.phase === "all_clear") return "Confirming your result…";
  const remaining = Math.ceil(event.refuge.secure_by - seconds);
  if (state.held_ms >= event.refuge.hold_seconds * 1000) return "Bay secured · Stay until all clear";
  if (remaining <= 0) return "Second wall · Checking bay hold";
  if (state.held_ms > 0) return "Keep still · " + (state.held_ms / 1000).toFixed(1) + " / " + event.refuge.hold_seconds + " s";
  return "MTS lot · Stop in either ring · " + remaining + "s";
}

// Leave personal destinations alone, including a replacement chosen mid-event.
export function clearStormRoute(destination: { stormEventId?: string } | null, id: string) {
  return !!id && destination?.stormEventId === id;
}
