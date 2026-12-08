import { tintNativeIrisPixels } from "./irisPigment";

// This cache contains only small crops made from the actor already in memory.
// Portrait workers skip it; no texture fetch or extra WebGL context is needed.
const samples = new Map<string, string>();
const requested = new Map<string, string | undefined>();
const listeners = new Set<() => void>();
let source: ImageData | undefined;
let canvas: HTMLCanvasElement | undefined;
let context: CanvasRenderingContext2D | null | undefined;
let scheduled = false;

const sampleKey = (id: string, color?: string) => id === "original" ? "original" : `${id}:${color ?? ""}`;
function notify() { for (const listener of listeners) listener(); }
function scheduleSample() {
  if (!source || !context || !canvas || scheduled) return;
  const next = [...requested].find(([key]) => !samples.has(key));
  if (!next) return;
  scheduled = true;
  // Yield between tiles so opening the chooser does not stall the live actor.
  setTimeout(() => {
    scheduled = false;
    if (!source || !context || !canvas) return;
    const [key, color] = next;
    const data = color ? tintNativeIrisPixels(source.data, color, source.width) : source.data;
    const pixels = context.createImageData(source.width, source.height);
    pixels.data.set(data);
    context.putImageData(pixels, 0, 0);
    samples.set(key, canvas.toDataURL("image/png"));
    notify();
    scheduleSample();
  }, 0);
}

export const hasNativeIrisImage = () => Boolean(source);

/** Called when Rook or a donor selection exposes the embedded original eye map. */
export function publishNativeIrisImage(image: unknown) {
  if (source || !image || typeof image !== "object" || typeof document === "undefined") return;
  const dimensions = image as { width?: unknown; height?: unknown; naturalWidth?: unknown; naturalHeight?: unknown };
  const width = dimensions.naturalWidth || dimensions.width;
  const height = dimensions.naturalHeight || dimensions.height;
  if (typeof width !== "number" || typeof height !== "number" || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
  try {
    canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    // Match the original full-eyeball UV disc used by the authored-eye cards.
    // Three also permits raw DataTexture images; Canvas validates the decoded
    // bitmap/image here and the catch below leaves those unsupported sources alone.
    context.drawImage(image as CanvasImageSource, width * .297, height * .297, width * .406, height * .406, 0, 0, 128, 128);
    source = context.getImageData(0, 0, 128, 128);
    scheduleSample();
  } catch {
    // Keep the explicit original-detail placeholder if a browser cannot read it.
    source = undefined; canvas = undefined; context = undefined;
  }
}

export function requestNativeEyePreview(id: string, color?: string) {
  requested.set(sampleKey(id, color), id === "original" ? undefined : color);
  scheduleSample();
}
export const nativeEyePreview = (id: string, color?: string) => samples.get(sampleKey(id, color)) ?? "";
export function subscribeNativeEyePreview(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
