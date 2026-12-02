// Cosmetic bookmarks belong to one career on this device. Storage can be disabled.
const sessionMarks = new Map<string, string>();

function markKey(speaker: string, kind: string) {
  return `avensky-garage-story-v1:${speaker}:${kind}`;
}
export function storyMark(speaker: string, kind: "opening" | "news" | "firstDay") {
  const key = markKey(speaker, kind);
  if (sessionMarks.has(key)) return sessionMarks.get(key);
  try { return localStorage.getItem(key) ?? undefined; } catch { return undefined; }
}
export function setStoryMark(speaker: string, kind: "opening" | "news" | "firstDay", value: string) {
  const key = markKey(speaker, kind);
  try {
    localStorage.setItem(key, value);
    sessionMarks.delete(key);
  } catch { sessionMarks.set(key, value); }
}

export function markNewGarageStory(owner: string, slot: string) {
  setStoryMark(JSON.stringify([owner, slot]), "opening", "pending");
}

// An authored harbor radio rotation shared by date. It grants no quest progress.
const harborBulletins = ["luma", "ferry", "meet"] as const;
export function harborBulletin(now = Date.now()) {
  const day = Math.floor(now / 86_400_000);
  return { day: String(day), bulletin: harborBulletins[day % harborBulletins.length] };
}

export function hasSisterMessage(speaker: string, now = Date.now()) {
  const first = storyMark(speaker, "firstDay");
  return first != null && /^\d+$/.test(first) && Number(first) < Math.floor(now / 86_400_000);
}

export function dialogueActorKey(owner: string | null | undefined, slot: string | null | undefined, rig: string | undefined) {
  return rig ? JSON.stringify([owner ?? "device", slot ?? rig]) : null;
}
