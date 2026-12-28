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
    const gl = canvas.getContext("webgl2", {
      alpha: true, antialias: false, powerPreference: "high-performance",
    });
    if (!gl || gl.isContextLost()) return false;
    // Use the same canvas, before loading the garage model or the character.
    // A software context can succeed here but crash while drawing either one.
    return !privateRegionalStaging() || new URLSearchParams(location.search).has("garage-3d") ||
      !softwareContext(gl);
  } catch {
    return false;
  }
}
