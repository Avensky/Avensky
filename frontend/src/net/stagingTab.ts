/** Only a nonsecret selector is kept per tab. Grants remain HttpOnly cookies. */
export const STAGING_TAB_SLOT_KEY = "avensky.staging.tab-slot.v1";
export const STAGING_TAB_PROFILE_KEY = "avensky:staging-tab-profile-v1";
const prefix = "/__alpha/tab-session/";
const invalidSlot = "invalid";

export function stagingTabSlot(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const slot = window.sessionStorage.getItem(STAGING_TAB_SLOT_KEY);
    return slot === null || /^[0-9a-f]{32}$/.test(slot) ? slot : invalidSlot;
  } catch {
    // Broken tab storage is not a reason to select another account.
    return invalidSlot;
  }
}

export function stagingSocketProtocol(takeover = false): string | undefined {
  const slot = stagingTabSlot();
  if (slot === null) return takeover ? "avensky-reconnect-v1" : undefined;
  return `avensky-tab-${takeover ? "reconnect-" : ""}v1.${slot}`;
}

/** Prevent a background reconnect or a reload from adopting another profile. */
export function confirmStagingTabProfile(profile: unknown): boolean {
  if (typeof profile !== "string" || !profile) return false;
  try {
    const expected = window.sessionStorage.getItem(STAGING_TAB_PROFILE_KEY);
    if (expected !== null && expected !== profile) return false;
    window.sessionStorage.setItem(STAGING_TAB_PROFILE_KEY, profile);
    return window.sessionStorage.getItem(STAGING_TAB_PROFILE_KEY) === profile;
  } catch { return false; }
}

/** Versioned routes fail closed even when an old portal ignores new headers. */
export function stagingPortalRequest(path: string, headers: HeadersInit = {}): { path: string; headers: Headers } {
  const selected = new Headers(headers);
  const slot = stagingTabSlot();
  if (slot === null) return { path, headers: selected };
  selected.set("X-Avensky-Tab-Slot", slot);
  const route = path.startsWith("/__alpha/") ? prefix + path.slice("/__alpha/".length)
    : path === "/sign-in" ? prefix + "sign-in" : path;
  return { path: route, headers: selected };
}
