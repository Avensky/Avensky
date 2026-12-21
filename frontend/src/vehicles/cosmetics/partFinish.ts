import { Color, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { staticVehicleBatchSources } from "../tools/staticVehicleBatches.ts";
import { camaroPaintBand } from "../../game/preview/camaroPaint.ts";
import { normalizePartPaint, partSurfaces, type PartColor, type PartPaint } from "./partPaint.ts";

// Three concatenates complete source buffers, including unused vertices.
// Work in vertex IDs, never draw offsets. Do not edit shared attributes or
// trust a loader-provided list of names as proof of a batch's provenance.
type Range = { color: PartColor; start: number; end: number };
function paintRanges(mesh: Mesh, material: string, surfaces: ReturnType<typeof partSurfaces>) {
  const ranges: Range[] = [];
  let start = 0;
  for (const source of staticVehicleBatchSources(mesh) ?? [mesh]) {
    const count = source.geometry.attributes.position?.count;
    const hit = surfaces.find(s => s.mesh === source.name && s.material === material &&
      s.vertices === count && s.indices === source.geometry.index?.count);
    const end = start + count;
    if (hit?.roof) {
      for (const [a,b] of hit.roof) ranges.push({ color: hit.color, start: start + a, end: start + b });
    } else if (hit) {
      const split = start + (hit.mirrorVertices ?? 0);
      if (split > start) ranges.push({ color: "mirrorCapsColor", start, end: split });
      ranges.push({ color: hit.color, start: split, end });
    }
    start = end;
  }
  return start === mesh.geometry.attributes.position?.count ? ranges : [];
}

// Follow the existing body material until a part has its own color. Insert
// before the side print, so a door can be repainted without covering vinyl.
// The BRZ spoiler inherits the trunk design unless given a solid override.
export function mountPartPaint(root: Object3D, model: string) {
  const surfaces = partSurfaces(model);
  if (!surfaces.length) return;
  const release: Array<() => void> = [];
  const uniforms = new Map<PartColor, { value: Color }>();
  const uniform = (key: PartColor) => {
    const item = uniforms.get(key) ?? { value: new Color(-1, -1, -1) };
    uniforms.set(key, item);
    return item;
  };
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
    const source = mesh.material;
    if (!surfaces.some(s => s.material === source.name)) return;
    const ranges = paintRanges(mesh, source.name, surfaces);
    if (!ranges.length) return;
    const paint = source.clone();
    const spoiler = ranges[0].color === "spoilerColor";
    const previous = source.onBeforeCompile;
    const key = source.customProgramCacheKey();
    const single = ranges.length === 1 && ranges[0].start === 0 && ranges[0].end === mesh.geometry.attributes.position.count;
    const slots: Record<string, { value: Color }> = {};
    let mask = "", declarations = "";
    if (single) slots.avPartColor = uniform(ranges[0].color);
    else {
      const colors = [...new Set(ranges.map(r => r.color))];
      colors.forEach((color, i) => {
        slots["avPart" + i] = uniform(color);
        declarations += `uniform vec3 avPart${i};\n`;
      });
      mask = ranges.map(({ start, end, color }) =>
        `if (gl_VertexID >= ${start} && gl_VertexID < ${end}) avPartColor = avPart${colors.indexOf(color)};`).join("\n");
    }
    paint.customProgramCacheKey = () => key + "|part-coat-" + model + "-" + mask;
    paint.onBeforeCompile = function(shader, renderer) {
      previous.call(this, shader, renderer);
      Object.assign(shader.uniforms, slots);
      if (mask) {
        shader.vertexShader = declarations + "varying vec3 avPartColor;\n" +
          shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\navPartColor = vec3(-1.0);\n" + mask);
      }
      const coat = model === "camaro" ? `
        #ifdef USE_MAP
          vec3 avCamaroCoat = avPartColor;
          ${camaroPaintBand}
        #else
          diffuseColor.rgb = avPartColor;
        #endif
      ` : "diffuseColor.rgb = avPartColor;";
      const slot = spoiler ? "#include <roughnessmap_fragment>" : "#include <color_fragment>";
      shader.fragmentShader = (mask ? "varying" : "uniform") + " vec3 avPartColor;\n" + shader.fragmentShader.replace(slot, `
        if (avPartColor.r >= 0.0) {
          ${coat}
        }
        ${slot}`);
    };
    mesh.material = paint;
    release.push(() => {
      if (mesh.material === paint) mesh.material = source;
      paint.dispose();
    });
  });
  return {
    update(appearance?: PartPaint) {
      const colors = normalizePartPaint(appearance, model);
      for (const [key, tint] of uniforms) {
        if (colors[key] === "factory") tint.value.setRGB(-1, -1, -1);
        else tint.value.set(colors[key]);
      }
    },
    dispose() {
      for (const restore of release.splice(0)) restore();
    },
  };
}
