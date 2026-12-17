import { authoredEye } from "./authoredEyes";
import { tintIrisPixels } from "./irisPigment";

const sources = new Map<string, ImageData>();
const samples = new Map<string, string>();
const requested = new Map<string, { id: string; color: string }>();
const failedSources = new Set<string>();
const failedSamples = new Set<string>();
const listeners = new Set<() => void>();
let scheduled = false;
const sampleKey = (id: string, color: string) => `${id}:${color}`;
const publish = () => { for (const listener of listeners) listener(); };

function scheduleSample() {
  if (scheduled || typeof document === "undefined") return;
  const next = [...requested].find(([key, request]) => sources.has(request.id)
    && !samples.has(key) && !failedSamples.has(key) && !failedSources.has(request.id));
  if (!next) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    const [key, request] = next;
    const source = sources.get(request.id), option = authoredEye(request.id);
    if (!source || !option) { failedSamples.add(key); publish(); scheduleSample(); return; }
    try {
      const canvas = document.createElement("canvas");
      canvas.width = source.width; canvas.height = source.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Color preview canvas unavailable");
      const pixels = context.createImageData(source.width, source.height);
      pixels.data.set(tintIrisPixels(source.data, request.color, option.color, true, source.width));
      context.putImageData(pixels, 0, 0);
      samples.set(key, canvas.toDataURL("image/png"));
    } catch { failedSamples.add(key); }
    publish();
    scheduleSample();
  }, 0);
}

/** Read each decoded image once; color cards share small crops and use no WebGL. */
export function publishAuthoredEyePreview(id: string, image: HTMLImageElement) {
  if (sources.has(id) || failedSources.has(id) || !image.naturalWidth || !image.naturalHeight) return;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Color preview canvas unavailable");
    context.drawImage(image, image.naturalWidth * .297, image.naturalHeight * .297,
      image.naturalWidth * .406, image.naturalHeight * .406, 0, 0, 128, 128);
    sources.set(id, context.getImageData(0, 0, 128, 128));
    scheduleSample();
  } catch {
    // A blocked canvas cannot change the live actor; tell the card why it is
    // still showing the original image and never spin a retry loop.
    failedSources.add(id);
    publish();
  }
}

export function requestAuthoredEyePreview(id: string, color: string) {
  const key = sampleKey(id, color);
  if (!requested.has(key)) { requested.set(key, { id, color }); publish(); }
  scheduleSample();
}
export const authoredEyePreview = (id: string, color?: string) => color ? samples.get(sampleKey(id, color)) ?? "" : "";
export function authoredEyePreviewStatus(id: string, color?: string) {
  if (!color) return "idle";
  const key = sampleKey(id, color);
  if (failedSources.has(id) || failedSamples.has(key)) return "unavailable";
  return samples.has(key) ? "ready" : "pending";
}
export function subscribeAuthoredEyePreview(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
