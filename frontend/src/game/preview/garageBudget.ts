import type { WebGLRenderer } from "three";

export function privateRegionalStaging() {
  return typeof location !== "undefined" && location.origin === "https://staging.avensky.com" &&
    Boolean(import.meta.env?.VITE_PRIVATE_REGIONAL_SURFACE_SHA256);
}

// The signed-in UI and startup shell can mount from different bundles. Read
// the shared host before starting a departure that needs a rendered apron.
export function stagingRoadViewRequested() {
  return privateRegionalStaging() && (new URLSearchParams(location.search).has("garage-safe") ||
    (typeof document !== "undefined" && !!document.querySelector("[data-live-garage][data-garage-unavailable]")));
}

// A renderer process can exit before WebGL has a chance to report context loss.
// Arm once per garage mount. Only the interrupted tab's next load can consume it.
export function recoverInterruptedGarage() {
  if (!privateRegionalStaging() || typeof window === "undefined") return false;
  const key = "avensky:garage-starting";
  try {
    const storage = window.sessionStorage;
    const stamp = storage.getItem(key);
    const now = Date.now();
    const age = now - Number(stamp);
    if (stamp !== null && age >= 0 && age < 120_000 && !new URLSearchParams(location.search).has("garage-3d")) {
      storage.removeItem(key);
      return true;
    }
    const marker = String(now);
    storage.setItem(key, marker);
    const clear = () => {
      window.removeEventListener("pagehide", clear);
      window.clearTimeout(timer);
      try {
        if (storage.getItem(key) === marker) storage.removeItem(key);
      } catch { /* Storage may have been disabled while the page was open. */ }
    };
    // A normal navigation or a stable startup should never force fallback.
    const timer = window.setTimeout(clear, 30_000);
    window.addEventListener("pagehide", clear, { once: true });
  } catch { /* Restricted storage still permits capability-based fallback. */ }
  return false;
}

function softwareContext(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    return /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i.test(name);
  } catch { return false; } // Hidden driver names do not imply a software renderer.
}

// Cache per renderer. Restricted devices can hide the driver name.
const constrained = new WeakMap<WebGLRenderer, boolean>();
export function softwareGarage(renderer: WebGLRenderer) {
  const cached = constrained.get(renderer);
  if (cached !== undefined) return cached;
  let limited = typeof location !== "undefined" && new URLSearchParams(location.search).has("garage-safe");
  try { limited ||= softwareContext(renderer.getContext()); }
  catch { /* Keep normal quality when the context is not exposed. */ }
  constrained.set(renderer, limited);
  return limited;
}

export function softwareDpr(width:number, height:number) {
  return Math.min(1, Math.sqrt(900000 / Math.max(1,width*height)));
}

// A browser can expose WebGL2RenderingContext after losing its GPU process.
// Acquire the actual canvas once, before Fiber configures its asynchronous root.
export function garageContextAvailable(canvas: HTMLCanvasElement) {
  try {
    const checkDriver = privateRegionalStaging() && !new URLSearchParams(location.search).has("garage-3d");
    const gl = canvas.getContext("webgl2", {
      alpha: true, antialias: false, powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: checkDriver,
    });
    if (!gl || gl.isContextLost()) return false;
    // Use the same canvas, before loading the garage model or the character.
    // A software context can succeed here but crash while drawing either one.
    return !checkDriver || !softwareContext(gl);
  } catch {
    return false;
  }
}
