import { Color, type MeshStandardMaterial } from "three";
import type { LayoutObject } from "../document/layoutDocument";

/** The measured approach models already contain paint. Only the three curved
 * terrain ribbons need it, so rest bays and ordinary excavation stay unmarked. */
export function coastalPaintedRoad(item: LayoutObject) {
  return item.piece === "terrain-grid" && item.terrain?.columns === 2 &&
    item.terrain.surface === "firm" && item.terrain.traffic === "two-way" &&
    /^u4-coastal-road-(?:harbor-grade|bluffs|hillside-grade)$/.test(item.id);
}

const yellow = new Color("#f4c344").toArray().join(","), white = new Color("#e5e4d9").toArray().join(",");
type Compile = MeshStandardMaterial["onBeforeCompile"];

/** Paint uses metre distances from the actual curved terrain banks. Applying
 * it before the pavement weather layer keeps rain and wet sheen on the lines. */
export function coastalRoadFinish(surface: Compile): Compile {
  return (shader, renderer) => {
    surface(shader, renderer);
    shader.vertexShader = `attribute vec2 coastalStripeBanks; varying vec2 coastalPaintBanks;\n` +
      shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        coastalPaintBanks = coastalStripeBanks;`);
    shader.fragmentShader = `varying vec2 coastalPaintBanks;\n` +
      shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        float coastalAcross = .5 * (coastalPaintBanks.x - coastalPaintBanks.y);
        float coastalAA = max(.001, fwidth(coastalAcross));
        float coastalYellow = 1. - smoothstep(.047, .057 + coastalAA, abs(abs(coastalAcross) - .13));
        float coastalWhite = 1. - smoothstep(.065, .075 + coastalAA, abs(min(coastalPaintBanks.x, coastalPaintBanks.y) - .26));
        float coastalFade = 1. - smoothstep(.14, .9, coastalAA);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${yellow}), coastalYellow * coastalFade);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${white}), coastalWhite * coastalFade);`);
  };
}
