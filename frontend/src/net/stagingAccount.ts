/** Same-origin staging access. Never persist passwords, invite links, or session tokens. */
import { stagingPortalRequest, stagingTabSlot } from "./stagingTab.ts";
export type AlphaSession = { email: string; admin: boolean; hasMfa: boolean };
export type AlphaResponse = { message?: string; error?: string; email?: string; sent?: boolean; url?: string };

export async function alphaSession(owner?: string): Promise<AlphaSession> {
  const request = stagingPortalRequest("/__alpha/session", { Accept: "application/json" });
  const response = await fetch(request.path, {
    credentials: "same-origin", cache: "no-store", headers: request.headers,
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
    throw new Error("The staging account service needs an update. Open the Account portal instead.");
  const value: unknown = await response.json();
  if (!value || typeof value !== "object") throw new Error("Account information is unavailable.");
  const fields = value as Partial<AlphaSession>;
  if (request.path !== "/__alpha/session" && owner !== undefined &&
      (value as { profileId?: unknown }).profileId !== owner)
    throw new Error("This tab's account does not match the active player.");
  if (typeof fields.email !== "string" || typeof fields.admin !== "boolean")
    throw new Error("Account information is unavailable.");
  return { email: fields.email, admin: fields.admin, hasMfa: fields.hasMfa === true };
}

/** Kept only by the currently signed-in roster. Returning from the account portal revalidates it. */
export function createRosterAccountSession(owner: string) {
  let cached: AlphaSession | undefined;
  let expires = 0;
  let pending: Promise<AlphaSession> | undefined;
  const peek = () => Date.now() < expires ? cached : undefined;

  function read() {
    if (pending) return pending;
    const fresh = peek();
    if (fresh) return Promise.resolve(fresh);
    const request: Promise<AlphaSession> = alphaSession(owner).then(value => {
      if (pending === request) {
        cached = value;
        expires = Date.now() + 30_000;
      }
      return value;
    }).finally(() => { if (pending === request) pending = undefined; });
    pending = request;
    return request;
  }

  function expire() { cached = undefined; pending = undefined; }
  return { owner, peek, read, expire };
}
export type RosterAccountSession = ReturnType<typeof createRosterAccountSession>;

export async function alphaAction(endpoint: "testers/invite" | "account/email-request" | "account/delete-request",
  fields: Record<string, string>, owner?: string): Promise<AlphaResponse> {
  const request = stagingPortalRequest("/__alpha/" + endpoint, { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" });
  if (owner) request.headers.set("X-Avensky-Expected-Profile", owner);
  const response = await fetch(request.path, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: request.headers,
    body: new URLSearchParams(fields),
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error("This account action is unavailable until staging access is updated.");
  const value = await response.json() as AlphaResponse;
  if (!response.ok) throw new Error(value.error || "The account request could not be completed.");
  return value;
}

export const sessionEndNotices = {
  "session-replaced": "You signed in on another device. Sign in again to play here. If this wasn’t you, use Forgot password.",
  "session-expired": "Your session ended. Sign in again to play.",
};
export type SessionEndReason = keyof typeof sessionEndNotices;
// A duplicate tab still has a valid session. Only an explicit request opens
// the public form. Its notice makes the portal omit credentials on that GET.
const signInNotices = {
  ...sessionEndNotices,
  "other-tab": "Reconnect to the same account, or sign in to another account in this tab without changing the other tabs.",
};
type PortalNavigation = { independentTabGrants?: number; showSignIn(signOut: boolean, notice?: string, independent?: boolean): Promise<void>; showAccount?(section?: string): Promise<void> };
let returning: { signOut: boolean; done: Promise<void> } | undefined;

/** A scoped session never opens a native unselected account page in a new tab. */
export async function openStagingAccount(section = ""): Promise<void> {
  if (stagingTabSlot() === null) {
    window.open("/__alpha/account" + section, "_blank", "noopener,noreferrer");
    return;
  }
  const portal = window as Window & { avenskyPortalNavigation?: PortalNavigation };
  if (!portal.avenskyPortalNavigation) {
    const script = "/__alpha/entry/sign-in-navigation.js";
    await import(/* @vite-ignore */ script);
  }
  if (!portal.avenskyPortalNavigation?.showAccount) throw new Error("The selected account portal needs an update.");
  await portal.avenskyPortalNavigation.showAccount(section);
}

/** The server may close the game socket while its sign-out POST is in flight. */
export function returnToStagingSignIn(signOut = false, reason?: keyof typeof signInNotices): Promise<void> {
  if (returning) {
    if (!signOut || returning.signOut) return returning.done;
    // A passive session check must never consume a player's explicit revocation.
    return returning.done.catch(() => {}).then(() => returnToStagingSignIn(true));
  }
  const done = (async () => {
    const portal = window as Window & { avenskyPortalNavigation?: PortalNavigation };
    if (!portal.avenskyPortalNavigation) {
      const script = "/__alpha/entry/sign-in-navigation.js";
      await import(/* @vite-ignore */ script);
    }
    const navigation = portal.avenskyPortalNavigation;
    if (!navigation) throw new Error("The staging sign-in page is unavailable. Try again.");
    if (reason === "other-tab") {
      if (navigation.independentTabGrants !== 1) throw new Error("The independent account portal needs an update. Your other tabs have not been changed.");
      await navigation.showSignIn(signOut, signInNotices[reason], true);
    } else await navigation.showSignIn(signOut, reason && signInNotices[reason]);
  })().finally(() => { returning = undefined; });
  returning = { signOut, done };
  return done;
}
