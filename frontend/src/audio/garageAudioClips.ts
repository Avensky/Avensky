import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets";

export const GARAGE_AUDIO_CLIPS = ["step-left", "step-right", "door", "belt", "engine-idle", "engine-pull", "harbor"] as const;
export type GarageAudioClip = typeof GARAGE_AUDIO_CLIPS[number];

const base = (import.meta.env.VITE_GARAGE_DEPARTURE_AUDIO_BASE as string | undefined)
  || (import.meta.env.DEV ? "/local-garage-audio" : "");
export const garageAudioAvailable = Boolean(base || stagingAssetsEnabled);

function clipUrl(clip: GarageAudioClip) {
  if (stagingAssetsEnabled) {
    // Verified private MP3 payloads installed under the gateway's binary type.
    const path = `/models/garage-departure/${clip}.bin`;
    return assetAvailable(path) ? assetUrl(path) : undefined;
  }
  return base ? `${base.replace(/\/$/, "")}/${clip}.mp3` : undefined;
}

// Boarding and driving share the same decode. A replaced AudioContext or asset
// release gets its own entry; canceled consumers cannot invalidate another one.
const contexts = new WeakMap<AudioContext, Map<string, Promise<AudioBuffer | null>>>();
export function loadGarageAudioClip(clip: GarageAudioClip, context: AudioContext) {
  const url = clipUrl(clip);
  if (!url) return Promise.resolve(null);
  let buffers = contexts.get(context);
  if (!buffers) { buffers = new Map(); contexts.set(context, buffers); }
  let pending = buffers.get(url);
  if (!pending) {
    const cache = buffers;
    pending = fetch(url)
      .then(response => {
        if (!response.ok) throw Error("Garage audio unavailable");
        return response.arrayBuffer();
      })
      .then(data => context.decodeAudioData(data))
      .catch(() => { cache.delete(url); return null; });
    buffers.set(url, pending);
  }
  return pending;
}
