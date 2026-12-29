import { MeshStandardMaterial, type Material } from "three";

// Slot IDs belong to the digest-pinned road exports. Keep the original
// material names for the workshop, lights, wheels and glass classifiers.
type Rect = [number, number, number, number];
type Edition = {
  color: number;
  panels: number[];
  plates?: number[];
  hidden?: number[];
  masks?: Record<number, Rect[]>;
};
const engine: Rect[] = [[0,.19,.40,.45]];
const editions: Record<string, Edition> = {
  "review-supra-jza80-bomex": {
    color: 0xb21718, panels: [16,17], plates: [15], masks: {5:engine}
  },
  "review-supra-jza80-versus": {
    color: 0xc1ac81, panels: [20], plates: [19], masks: {4:engine}
  },
  "review-trueno-ae86-project-d": {
    color: 0xe7e6df, panels: [8], masks: {2:[[0,.63,1,1]]}
  },
  "review-bmw-m3-e46-gtr-2005": {
    color: 0xaab0ba, panels: [3],
    masks: {2:[[.43,.115,.816,.558],[.39,.57,.94,.75],[0,.78,.94,1]],
            12:[[0,.64,.36,1],[.36,.94,.64,1]]}
  },
  "review-corvette-stingray-harlows": {
    color: 0x14558c, panels: [9,10,20], hidden: [19]
  },
  "review-camry-stock-car-nascar-2015": {
    color: 0xebebe5, panels: [1],
    masks: {0:[[.66,.27,1,.49],[0,.49,1,.59]],3:[[.20,.89,.80,1]]}
  }
};

export function editionSurface(id: string, source: Material) {
  const spec = editions[id];
  if (!spec || !(source instanceof MeshStandardMaterial)) return;
  const key = source.userData.avenlab?.id;
  if (typeof key !== "string" || !/^material_\d+$/.test(key)) return;
  const slot = Number(key.slice(9));
  const paint = spec.panels.includes(slot);
  const mask = spec.masks?.[slot];
  if (!paint && !mask && !spec.plates?.includes(slot) && !spec.hidden?.includes(slot)) return;
  const copy = source.clone();
  if (spec.hidden?.includes(slot)) {
    copy.visible = false;
  } else if (mask) {
    // Palomar R's exterior and interior atlases carry solid trim underneath
    // the badge edits. Their normal panel pass is skipped by this override.
    if (id === "review-bmw-m3-e46-gtr-2005" && !source.alphaTest && !source.alphaMap) {
      copy.transparent = false;
      copy.opacity = 1;
      copy.depthWrite = true;
    }
    // Some badges share a texture with working gauges or the radiator.
    // Limit the replacement to their UV islands, leaving the source untouched.
    const condition = mask.map(([x,y,r,b]) =>
      `(p.x >= ${x.toFixed(4)} && p.y >= ${y.toFixed(4)} && p.x <= ${r.toFixed(4)} && p.y <= ${b.toFixed(4)})`
    ).join(" || ");
    // The Mission emblems use an alpha-cut decal. Recoloring that layer
    // leaves its silhouette visible, so expose the grille underneath.
    const ink = id === "review-camry-stock-car-nascar-2015" && slot === 0
      ? "discard;" : "diffuseColor = vec4(vec3(0.018),1.0);";
    copy.customProgramCacheKey = () => id + ":" + key;
    copy.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        #ifdef USE_MAP
          {
            vec2 p = fract(vMapUv);
            if (${condition}) { ${ink} }
          }
        #endif
      `);
    };
  } else {
    copy.map = copy.alphaMap = null;
    copy.vertexColors = copy.transparent = false;
    copy.depthWrite = true;
    copy.opacity = 1;
    copy.alphaTest = 0;
    copy.color.set(paint ? spec.color : 0x24282b);
    copy.roughness = .26;
    copy.metalness = .42;
  }
  return copy;
}
