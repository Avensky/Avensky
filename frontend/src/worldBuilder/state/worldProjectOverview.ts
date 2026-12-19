import { regionalWorld } from "../../store/selection/worldTemplates.ts";
import type { WorldProjectSummary } from "./worldProjectStorage.ts";

export type WorldProjectOverview = {
  current: WorldProjectSummary[];
  archived: WorldProjectSummary[];
  primary: WorldProjectSummary | null;
};

/** Archive is a view of other map IDs. Keep every draft, identity and saved-world
 * reference intact, including when its installed template is unavailable. */
export function worldProjectOverview(
  projects: readonly WorldProjectSummary[],
  activeProjectId: string | null = null,
): WorldProjectOverview {
  const ordered = [...projects].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  const current = ordered.filter(project => project.mapId === regionalWorld);
  const archived = ordered.filter(project => project.mapId !== regionalWorld);
  return {
    current,
    archived,
    primary: current.find(project => project.id === activeProjectId) ?? current[0] ?? null,
  };
}

/** A saved-world draft is still a device copy; this label never claims a live
 * save, current server revision, edit permission or synchronization. */
export function worldProjectKindLabel(project: Pick<WorldProjectSummary, "kind">) {
  return project.kind === "saved-world-draft" ? "Saved-world copy" : "Local draft";
}

/** Absolute local save time stays accurate without a relative-time refresh.
 * Explicit locale/time zone options also make fixed review captures repeatable. */
export function worldProjectUpdatedLabel(
  updatedAt: number,
  locale?: string | string[],
  timeZone?: string,
) {
  const date = new Date(updatedAt);
  if (!Number.isFinite(updatedAt) || updatedAt < 0 || !Number.isFinite(date.getTime()))
    return "Update time unavailable";
  return "Updated " + new Intl.DateTimeFormat(locale, {
    dateStyle: "medium", timeStyle: "short", ...(timeZone ? { timeZone } : {}),
  }).format(date);
}
