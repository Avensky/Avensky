import type { LampSite } from "./bayLampInstances.ts";
import type { BufferGeometry } from "three";

type Layer = { layer: number; geometry: BufferGeometry };
type Builder = typeof import("./baySurroundings.ts").baySurroundings;

// Only the verified sector stream can make a driving position ready. Keep
// these optional visuals outside its byte cache, request limit and receipt.
export function coastalScene(
  signal: AbortSignal, sectors: ReadonlyMap<string, Layer[]>,
  display?: (key: string, layers: Layer[]) => void,
  load = async (): Promise<Builder> => (await import("./baySurroundings.ts")).baySurroundings,
  lower?: Parameters<Builder>[5],
  lamps?: (sites:LampSite[])=>void,
  installed=false,
) {
  let build: Builder | undefined, current: Layer[] = [];
  let lastX = NaN, lastZ = NaN, lastUpdate = -Infinity, dirty = true;
  const replace = (layers: Layer[]) => {
    if(!layers.length)lamps?.([]);
    display?.("coastal-relief", layers);
    for (const { geometry } of current) geometry.dispose();
    current = layers;
  };
  signal.addEventListener("abort", () => {
    build = undefined;
    if (current.length) replace([]);
  }, { once: true });
  void load().then(builder => {
    if (!signal.aborted) build = builder;
  }).catch(() => { /* Keep the native road stream available on chunk failure. */ });
  return {
    current: () => current,
    invalidate() { dirty = true; },
    tick(x: number, z: number, now: number) {
      if (!build || signal.aborted) return;
      if (!sectors.size && !installed) {
        if (current.length) replace([]);
        dirty = true;
        return;
      }
      const cx = 64 * Math.round(x / 64), cz = 64 * Math.round(z / 64);
      const moved = cx !== lastX || cz !== lastZ;
      if (!moved && (!dirty || now - lastUpdate < 160)) return;
      const sites:LampSite[]=[];
      const layers=build(cx,cz,sectors.values(),!!display,false,lower,lamps?sites:undefined,installed);
      if(layers.length)lamps?.(sites);
      replace(layers);
      lastX = cx;
      lastZ = cz;
      lastUpdate = now;
      dirty = false;
    },
  };
}
