// Optional private review geometry only. Never part of a terrain batch,
// collision catalog, navigation surface or the normal room's water system.
// Positive 5 m marine interiors only. No fill between components or at banks.
export const strandVisualWaterNAVD88 = 0.75;
const trial = "1a04ce99b69b8fb08adc40faa272e647876382ec427558370838d9f03cc5d510";
const marine = "7be23e17c5c3493e9c4dc87bdc3130743d4fb65622ac0a64400c1982b57b3408";

async function authenticated(bytes: Uint8Array, expected: string) {
  const copy = new Uint8Array(bytes);
  const hash = await crypto.subtle.digest("SHA-256", copy);
  if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("") !== expected)
    throw Error("wrong Strand visual source");
  return JSON.parse(new TextDecoder().decode(copy));
}

// The exact trial digest pins EPSG:6340, the 1:1 frame, origin, generation,
// terrain revision and common local zero. A changed frame requires a new pair.
export async function openStrandMarineReview(index: Uint8Array, mask: Uint8Array) {
  if (index.byteLength !== 111911 || mask.byteLength > 65536) throw Error("visual packet size");
  const [source, fields] = await Promise.all([authenticated(index, trial), authenticated(mask, marine)]);
  const y = strandVisualWaterNAVD88 - source.landTestZeroNAVD88;
  const cells = new Map<string, string>(Object.entries(fields));
  // Materialize at most one 100 m tile per request. World coordinates are
  // evaluated in double precision before a single identical float32 cast.
  return function mesh(key: string) {
    const bits = cells.get(key);
    if (!bits) return undefined;
    const [, west, north] = /^ss1-E(\d+)-N(\d+)$/.exec(key)!;
    const positions: number[] = [], indices: number[] = [];
    const vertices = new Map<number, number>();
    function vertex(i: number, j: number) {
      const address = j * 21 + i;
      const prior = vertices.get(address);
      if (prior !== undefined) return prior;
      const id = positions.length / 3;
      positions.push(Number(west) + 5*i - 484724.6151178514, y,
        3619815.1366035114 - (Number(north) - 5*j));
      vertices.set(address, id);
      return id;
    }
    for (let k = 0; k < 400; k++) {
      const start = 2 * (k >> 3);
      if (!(parseInt(bits.slice(start, start + 2), 16) & (1 << (k & 7)))) continue;
      const i = k % 20, j = Math.floor(k / 20);
      const a = vertex(i,j), b = vertex(i+1,j), c = vertex(i,j+1), d = vertex(i+1,j+1);
      indices.push(a,c,b,b,c,d);
    }
    return {key, positions: Float32Array.from(positions), indices: Uint16Array.from(indices),
      visualOnly: true as const, state: "HOLD" as const};
  };
}
