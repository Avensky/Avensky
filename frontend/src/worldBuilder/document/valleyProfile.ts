/** Fixed downstream stations keep the two banks ordered even when a bend moves. */
export type ValleyPoint = { offset: number; width: number; bank: number; peak: number; pinned: boolean };
// Absent scenery identifies the original generator. Keep it reproducible so
// reviewing an older draft can distinguish generated pieces from hand edits.
export type ValleyRecipe = { version: 1; scenery?: 2; points: ValleyPoint[]; crossing: 0 | 2 | 4 | 6; seed: number };
export const valleyLimits = { offset: [-52,52], width: [14,40], bank: [6,18], peak: [12,86] } as const;
export const valleyDefault: ValleyRecipe = {
  version: 1, scenery: 2, crossing: 4, seed: 17,
  points: [-21,7,26,-6,-23,3,32,13,-16].map((offset,i) => ({
    offset, width: [20,24,32,24,28,36,26,22,24][i], bank: 10,
    peak: [24,53,72,34,26,56,81,51,28][i], pinned: false,
  })),
};

export function validateValley(value: unknown): asserts value is ValleyRecipe {
  const v = value as ValleyRecipe;
  if (!v || v.version !== 1 || (v.scenery !== undefined && v.scenery !== 2) || ![0,2,4,6].includes(v.crossing) ||
      !Number.isSafeInteger(v.seed) || v.seed < 0 || v.seed > 0xffffffff ||
      !Array.isArray(v.points) || v.points.length !== 9) throw Error("Invalid River Valley recipe");
  for (const p of v.points) {
    if (!p || typeof p.pinned !== "boolean") throw Error("Invalid river handle");
    for (const key of Object.keys(valleyLimits) as (keyof typeof valleyLimits)[]) {
      const [lo,hi] = valleyLimits[key];
      if (!Number.isInteger(p[key]) || p[key]<lo || p[key]>hi)
        throw Error("River "+key+" must be "+lo+"–"+hi+" m");
    }
  }
}

export function varyValley(recipe: ValleyRecipe): ValleyRecipe {
  const seed = (recipe.seed+1) >>> 0;
  let state = Math.imul(seed ^ 0x47ca712d,0x9e3779b1) >>> 0;
  const draw = (min:number,max:number) => {
    state = (Math.imul(state,1664525)+1013904223) >>> 0;
    return min + Math.floor((max-min+1)*state/4294967296);
  };
  const phase = draw(0,628)/100;
  const points = recipe.points.map((p,i) => {
    const offset = Math.round(24*Math.sin(phase + i*1.27)) + draw(-4,4);
    const next = { offset, width: draw(19,34), peak: draw(22,82), bank: draw(7,14), pinned:false };
    return p.pinned ? p : next;
  });
  return { ...recipe, seed, points };
}
