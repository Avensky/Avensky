import { useState } from "react";

// A browsing preference only. The complete catalog still resolves old saves,
// outfit components, dependencies and dyes, even for archived pieces.
export const ROOK_EVERYDAY = [
  "dorian-original-01", "dorian-original-02", "dorian-original-03", "dorian-original-04",
  "dorian-original-05", "dorian-original-06", "dorian-original-07", "rook-leather-jacket",
  // One full-sleeve donor per shirt cut and one copy of each shared style.
  "dorian-original-02:shirt", "dorian-original-06:shirt", "dorian-original-07:shirt",
  "dorian-original-06:collar", "dorian-original-06:pants", "dorian-original-06:shoes",
  "dorian-original-01:coat", "dorian-original-04:coat", "rook-leather-jacket:coat",
  "rook-medieval:jacket-01", "rook-medieval:gambeson-02",
];

function readEveryday(key?: string): Set<string> {
  if (key) {
    try {
      const ids: unknown = JSON.parse(window.localStorage.getItem(key) ?? "null");
      if (Array.isArray(ids) && ids.every(id => typeof id === "string")) return new Set(ids);
    } catch { /* Blocked storage or a damaged preference. Keep the catalog usable. */ }
  }
  return new Set(ROOK_EVERYDAY);
}

/** DressingRoom remounts for each profile and career slot. */
export function useRookArchive(owner?: string) {
  const key = owner && "avensky-rook-everyday-v1:" + owner;
  const [everyday, setEveryday] = useState(() => readEveryday(key));
  const [temporary, setTemporary] = useState(false);

  function toggle(id: string) {
    const next = new Set(everyday);
    if (!next.delete(id)) next.add(id);
    setEveryday(next);
    try {
      if (key) window.localStorage.setItem(key, JSON.stringify([...next]));
      setTemporary(!key);
    } catch { setTemporary(true); }
  }
  return { everyday, temporary, toggle };
}
