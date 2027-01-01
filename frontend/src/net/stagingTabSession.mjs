// A nonsecret per-tab routing selector, never an admission token. Server must
// still validate the corresponding HttpOnly account grant on every request.
// Standalone draft helper: do not activate until native document/asset routing
// and the staging proxy can bind the same selection end to end.
export const tabSlotKey = "avensky.staging.tab-slot.v1";
const slotPattern = /^[0-9a-f]{32}$/;
const header = "x-avensky-tab-slot";
const valid = slot => typeof slot === "string" && slotPattern.test(slot);

export function createStagingTabSession({ storage, locks, randomUUID, origin, fetch: send }) {
  let state = "uninitialized", slot, release, pending = false;
  const snapshot = () => ({ state, ...(state === "selected" ? {slot} : {}) });
  const assertIdle = () => {
    if (pending) throw Error("Tab selection is already being resolved");
  };

  // sessionStorage can be copied by window.open / Duplicate Tab. The
  // origin-wide exclusive lock prevents that copy from silently sharing the
  // active tab's account. Web Locks are a UX/lifecycle guard, not auth.
  async function claim(candidate) {
    if (!locks?.request) return false;
    let settle;
    const acquired = new Promise(resolve => {settle=resolve;});
    let unlock;
    const held = new Promise(resolve => {unlock=resolve;});
    try {
      const operation = locks.request("avensky.staging.tab:" + candidate,
        {mode:"exclusive", ifAvailable:true}, lock => {
          settle(!!lock);
          return lock ? held : undefined;
        });
      Promise.resolve(operation).catch(() => settle(false));
    } catch { settle(false); }
    if (!await acquired) return false;
    release=unlock;
    slot=candidate;
    return true;
  }
  function relinquish() {
    release?.();
    release=undefined;
    slot=undefined;
  }

  async function initializeUnlocked() {
    if (state !== "uninitialized") return snapshot();
    try {
      const saved=storage.getItem(tabSlotKey);
      if (saved === null) state="unassigned";
      else if (!valid(saved)) state="invalid";
      else if (!locks?.request) state="unavailable";
      else state=await claim(saved) ? "selected" : "duplicate-or-unavailable";
      return snapshot();
    } catch {
      relinquish();
      state="unavailable";
      return snapshot();
    }
  }
  async function initialize() {
    assertIdle();
    pending=true;
    try { return await initializeUnlocked(); }
    finally { pending=false; }
  }

  // Only an explicit "use another account" or first independent sign-in may
  // call this. Never generate a fresh slot during background retry or reload.
  async function beginIndependentSignIn() {
    assertIdle();
    pending=true;
    try {
      await initializeUnlocked();
      if (state === "selected") throw Error("Sign out of this tab before changing its account");
      if (state === "closed") throw Error("Tab selection document is closed");
      try {
        const candidate=randomUUID().replaceAll("-", "").toLowerCase();
        if(!valid(candidate)||!await claim(candidate)) {
          state="unavailable";
          return snapshot();
        }
        // A copied storage label can only be replaced in this document's own
        // sessionStorage; it does not clear or revoke the other tab's grant.
        storage.setItem(tabSlotKey,candidate);
        if(storage.getItem(tabSlotKey)!==candidate) throw Error("Tab selection storage unavailable");
        state="selected";
        return snapshot();
      } catch {
        relinquish();
        state="unavailable";
        return snapshot();
      }
    } finally {pending=false;}
  }

  function selected() {
    if (state !== "selected" || !valid(slot) || !release)
      throw Error("No independently selected staging tab");
    // Storage must still agree with the leased slot. Never choose an implicit
    // legacy cookie when a label is absent, invalid, overwritten or copied.
    try {
      if(storage.getItem(tabSlotKey)===slot) return slot;
    } catch { /* fail closed */ }
    relinquish();
    state="invalid";
    throw Error("Staging tab selection changed");
  }

  function scopedFetch(input, options={}) {
    const selectedSlot=selected();
    const url=new URL(input,origin);
    if(url.origin!==origin || url.username || url.password)
      throw Error("Staging selection cannot be sent to another origin");
    // Scope the route as well as the header so older installed portals fail closed.
    if (url.pathname === "/sign-in") url.pathname = "/__alpha/tab-session/sign-in";
    else if (url.pathname.startsWith("/__alpha/") && !url.pathname.startsWith("/__alpha/tab-session/"))
      url.pathname = "/__alpha/tab-session/" + url.pathname.slice("/__alpha/".length);
    const headers=new Headers(options.headers);
    if(headers.has(header)) throw Error("Staging selector must come from the tab lease");
    headers.set(header,selectedSlot);
    return send(url.href,{...options,headers,credentials:"same-origin",mode:"same-origin",cache:"no-store"});
  }
  function socketProtocol(explicitReconnect=false) {
    if(typeof explicitReconnect!=="boolean") throw Error("Reconnect must be explicit");
    return "avensky-tab-"+(explicitReconnect?"reconnect-":"")+"v1."+selected();
  }
  // Call only when scoped sign-out has been confirmed by the server. Do not
  // clear other cookies, localStorage, another tab or a grant on page exit.
  function clearAfterConfirmedSignOut() {
    assertIdle();
    selected();
    try {
      storage.removeItem(tabSlotKey);
      if(storage.getItem(tabSlotKey)!==null) throw Error("Tab selection storage unavailable");
      state="unassigned";
    } catch { state="unavailable"; }
    finally { relinquish(); }
    return snapshot();
  }
  // Release the UX lease for a closing document while retaining its selector
  // for a real same-tab reload. No network sign-out is sent here.
  function closeDocument() {
    assertIdle();
    relinquish();
    state="closed";
  }

  return {initialize,beginIndependentSignIn,scopedFetch,socketProtocol,
    clearAfterConfirmedSignOut,closeDocument,snapshot};
}
