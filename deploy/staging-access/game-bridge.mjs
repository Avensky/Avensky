import { createServer } from "node:http";
import { createHmac } from "node:crypto";

export const LOGIN_FAILED = "The email, account name, or password is incorrect.";
const ACCOUNT_EXISTS = "That account name is unavailable.";
const REGISTERED_DEVICE = "Sign out before registering another account.";
const LOST_DEVICE = "This profile is unavailable on this server. Create a new device profile.";

export function gameBridge(key, url = "ws://127.0.0.1:9002/__alpha_bridge") {
  if (!/^[a-f0-9]{64}$/i.test(key)) throw Error("Set the staging game sign-in key.");
  function request(action, fields = {}) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url, { headers: { "X-Avensky-Alpha-Bridge": key } });
      const timeout = setTimeout(() => fail("The staging game did not respond. Try again."), 9000);
      function fail(message) {
        clearTimeout(timeout);
        socket.close();
        reject(Error(message));
      }
      socket.addEventListener("open", () => socket.send(JSON.stringify({ action, ...fields })), { once: true });
      socket.addEventListener("error", () => fail("Could not connect to staging game sign-in."), { once: true });
      socket.addEventListener("close", () => fail("The staging game closed the sign-in request."), { once: true });
      socket.addEventListener("message", ({ data }) => {
        clearTimeout(timeout);
        socket.close();
        try {
          const result = JSON.parse(data);
          if (result.ok === true) resolve(result.data ?? {});
          else if (result.type === "welcome") reject(Error("The staging game has not enabled invite sign-in yet."));
          else reject(Error(result.message || "The game account did not accept the request."));
        } catch {
          reject(Error("The staging game returned an invalid sign-in reply."));
        }
      }, { once: true });
    });
  }
  async function profileRequest(action, fields) {
    const result = await request(action, fields);
    if (!/^[a-f0-9]{32}$/i.test(result.profile_id ?? "")) throw Error("The game profile is unavailable.");
    return result.profile_id;
  }
  function authenticate(login, password, name, device_token) {
    return profileRequest(name === undefined ? "check" : "register", { login, password, name, device_token });
  }

  async function registerEmail(email, password, deviceToken) {
    try {
      return await authenticate(email, password, "New player", deviceToken);
    } catch (error) {
      if (deviceToken && [REGISTERED_DEVICE, LOST_DEVICE].includes(error.message))
        return registerEmail(email, password);
      if (error.message === ACCOUNT_EXISTS)
        throw Error("This email already has an Avensky account. Use its game password.");
      throw error;
    }
  }

  return {
    authenticate,
    recoveryProfile: login => profileRequest("recovery_profile", { login }),
    resetPassword: (profile_id, login, password) => request("reset_password", { profile_id, login, password }),
    async enroll(email, password, deviceToken) {
      try {
        return await authenticate(email, password);
      } catch (error) {
        if (error.message !== LOGIN_FAILED) throw error;
        return registerEmail(email, password, deviceToken);
      }
    },
    async serverId() {
      const { server_id } = await request("metadata");
      if (!/^[a-f0-9]{32}$/i.test(server_id ?? "")) throw Error("The staging game server is unavailable.");
      return server_id;
    },
    async supportsSessionTakeover() {
      return (await request("metadata")).session_takeover_version === 2;
    },
    async supportsTabGrants() {
      const metadata = await request("metadata");
      return metadata.session_takeover_version === 2 && metadata.tab_grant_version === 1;
    },
    sessionChanged: (profile_id, session_digest) => request("session_changed", { profile_id, session_digest }),
    disconnect: (profile_id, session_digest) => request("disconnect", { profile_id, session_digest }),
  };
}

// Caddy only uses this listener for its internal WebSocket admission check.
// The public portal listener never responds with bridge credentials.
export function gameSocketGate({ accounts, key, origin }) {
  return createServer({ requestTimeout: 5000, headersTimeout: 5000 }, (req, res) => {
    if (req.method !== "GET" || req.url !== "/socket" || req.headers.origin !== origin) {
      res.writeHead(403).end();
      return;
    }
    const selectedCookie = socketCookieName(req);
    if (!selectedCookie) { res.writeHead(403).end(); return; }
    const cookie = sessionCookie(req, selectedCookie);
    let viewer;
    try { viewer = accounts.viewer(cookie); }
    catch { res.writeHead(503).end(); return; }
    if (!viewer?.game_profile) { res.writeHead(401).end(); return; }
    const issued = Date.now();
    const mac = createHmac("sha256", key)
      .update(`avensky-staging-ws:${viewer.game_profile}:${issued}:${viewer.expires}:${viewer.digest}`);
    // A mixed old/new gateway or modified protocol must fail rather than
    // silently admit the legacy account. Old unscoped proof format is stable.
    if (selectedCookie !== cookieName)
      mac.update(":tab:" + req.headers["sec-websocket-protocol"]);
    const proof = mac.digest("hex");
    res.writeHead(204, {
      "X-Avensky-Alpha-Profile": viewer.game_profile,
      "X-Avensky-Alpha-Expires": String(viewer.expires),
      "X-Avensky-Alpha-Issued": String(issued),
      "X-Avensky-Alpha-Proof": `${viewer.digest}.${proof}`,
      "Cache-Control": "no-store",
    }).end();
  });
}

export const cookieName = "__Host-avensky-alpha";
const tabSlot = /^[0-9a-f]{32}$/;
const tabProtocol = /^avensky-tab-(?:reconnect-)?v1\.([0-9a-f]{32})$/;
const tabHeader = "x-avensky-tab-slot";

// A slot is a non-secret routing label, not admission proof. The associated
// HttpOnly cookie must still resolve to an active, non-revoked server grant.
// An explicitly selected invalid or absent slot must never use the legacy
// cookie or another tab's cookie.
export function portalCookieName(req) {
  const slot = req.headers[tabHeader];
  if (slot === undefined) return cookieName;
  return typeof slot === "string" && tabSlot.test(slot) ? cookieName + "-" + slot : undefined;
}

function socketCookieName(req) {
  if (req.headers[tabHeader] !== undefined) return undefined;
  const protocol = req.headers["sec-websocket-protocol"];
  if (protocol === undefined) return cookieName;
  if (typeof protocol !== "string") return undefined;
  const match = tabProtocol.exec(protocol);
  if (match) return cookieName + "-" + match[1];
  // Keep legacy and original explicit reconnect behavior; reject malformed or
  // mixed tab protocol offers instead of accidentally resolving the legacy login.
  return protocol.includes("avensky-tab-") ? undefined : cookieName;
}

export function sessionCookie(req, name = portalCookieName(req)) {
  if (!name || typeof req.headers.cookie !== "string") return "";
  const cookies = req.headers.cookie.split(";").map(row => row.trim())
    .filter(row => row.startsWith(name + "="));
  return cookies.length === 1 ? cookies[0].slice(name.length + 1) : "";
}

// Native document, module, image and GLB GETs cannot attach a tab header.
// They may share static bytes within an authorized browser, but never choose
// a player. The caller must restrict this to shared static-resource routes.
export function hasScopedBrowserGrant(req, accounts) {
  if (req.headers[tabHeader] !== undefined || typeof req.headers.cookie !== "string") return false;
  const names = new Set(req.headers.cookie.split(";").map(row => row.trim().split("=")[0])
    .filter(name => name?.startsWith(cookieName + "-") && tabSlot.test(name.slice(cookieName.length + 1))));
  if (names.size > 32) return false;
  for (const name of names) {
    if (accounts.viewer(sessionCookie(req, name))) return true;
  }
  return false;
}
