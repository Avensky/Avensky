import type { WebGLRenderer } from "three";

export function privateRegionalStaging() {
  return typeof location !== "undefined" && location.origin === "https://staging.avensky.com" &&
    Boolean(import.meta.env?.VITE_PRIVATE_REGIONAL_SURFACE_SHA256);
}

// Explicitly skip WebGL on staging even if a software driver can create a context.
export function stagingRoadViewRequested() {
  return privateRegionalStaging() && new URLSearchParams(location.search).has("garage-safe");
}

// Cache per renderer. Restricted devices can hide the driver name.
const constrained = new WeakMap<WebGLRenderer, boolean>();
export function softwareGarage(renderer: WebGLRenderer) {
  const cached = constrained.get(renderer);
  if (cached !== undefined) return cached;
  let limited = typeof location !== "undefined" && new URLSearchParams(location.search).has("garage-safe");
  try {
    const gl = renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    limited ||= /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i.test(name);
  } catch { /* Keep normal quality when the driver is not exposed. */ }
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
    return Boolean(gl && !gl.isContextLost());
  } catch {
    return false;
  }
}
