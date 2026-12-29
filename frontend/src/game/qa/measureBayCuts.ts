import { matchesRoom, selectSurfacePin, usesCoastalFrame, validManifest, decodeSector } from "../../world/regionalSurface.ts";
import { roadRows, type Layer } from "../../world/bayGround.ts";

// Search around the approved landmarks, not around a synthetic review
// piece. A transverse measurement describes the visible pavement only.
// A match does not establish a lane count, driving direction or tire support.
const sites = [
  ["Logan",2964,1644,true], ["I-5",6545,10485,false], ["Palm",5650,14645,true],
  ["Cays",2540,10490,false], ["Silver Strand",2220,9628,false], ["Coronado Bridge",1006,2775,true],
] as const;

export function measurePavement(layers: Layer[][], x: number, z: number, east: boolean) {
  const rows = roadRows(layers,east);
  const along = east ? x : z, across = east ? z : x;
  const cuts: { d:number; w:number; y:number; slope:number }[]=[];
  for (const [r,bands] of rows) {
    if (Math.abs(r-along)>96) continue;
    for (const b of bands) {
      if (b.overlap) continue;
      const u=(b.lo+b.hi)/2, w=b.hi-b.lo;
      const d=Math.hypot(u-across,r-along);
      if (d>200 || w<3.2) continue;
      const near=(k:number)=>rows.get(r+k)?.find(c=>!c.overlap && Math.abs((c.lo+c.hi)/2-u)<5.2 &&
        Math.abs(c.hi-c.lo-w)<.6 && Math.abs(c.left-b.left)<1.2);
      const prev=near(-4),next=near(4);
      if (!prev || !next) continue;
      const run=Math.hypot(8,(next.lo+next.hi-prev.lo-prev.hi)/2);
      const slope=(next.left+next.right-prev.left-prev.right)/2/run;
      if (Math.abs(slope)>.22) continue;
      cuts.push({d,w:w*8/run,y:(b.left+b.right)/2,slope});
    }
  }
  return cuts.sort((a,b)=>a.d-b.d)[0];
}

export async function measureBayCuts(receipt:Record<string,unknown>, signal:AbortSignal):Promise<string[]> {
  const { readSurface }=await import("../../world/roadViewSurface.ts");
  const world=receipt.world_id, revision=receipt.map_revision;
  if (typeof world!=="number" || typeof revision!=="string") throw Error("Missing regional installation");
  const digest=selectSurfacePin(import.meta.env.VITE_PRIVATE_REGIONAL_SURFACE_SHA256,receipt,world,revision);
  if (!digest) throw Error("Unverified visual pin");
  const manifest:unknown=JSON.parse(new TextDecoder().decode(await readSurface(digest,signal)));
  if (!validManifest(manifest) || !usesCoastalFrame(manifest) || !matchesRoom(manifest,receipt,world,revision))
    throw Error("Unsupported survey frame");
  const summary:string[]=[];
  for (const [label,x,z,east] of sites) {
    const nearby=Object.values(manifest.sectors).map(([sha,min,max])=>({
      sha,d:Math.hypot(Math.max(0,min[0]-x,x-max[0]),Math.max(0,min[1]-z,z-max[1])),
    })).filter(s=>s.d<=200).sort((a,b)=>a.d-b.d).slice(0,3);
    const loaded:Layer[][]=[];
    try {
      for (const {sha,d} of nearby) {
        if (d>12 && loaded.length && measurePavement(loaded,x,z,east)) break;
        signal.throwIfAborted();
        loaded.push(decodeSector(await readSurface(sha,signal)));
      }
      const cut=measurePavement(loaded,x,z,east);
      summary.push(label+(cut ?
        " · "+cut.w.toFixed(1)+" m wide · "+cut.y.toFixed(1)+" m high · "+Math.abs(cut.slope*100).toFixed(1)+"% grade · "+Math.round(cut.d)+" m from marker"
        : " · no stable cross section nearby"));
    } catch {
      signal.throwIfAborted();
      summary.push(label+" · sector unavailable");
    } finally {
      for (const sector of loaded) for (const {geometry} of sector) geometry.dispose();
    }
  }
  return summary;
}
