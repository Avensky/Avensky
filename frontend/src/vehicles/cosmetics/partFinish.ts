import { Color, Matrix4, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { staticVehicleBatchSources } from "../tools/staticVehicleBatches.ts";
import { camaroPaintBand } from "../../game/preview/camaroPaint.ts";
import { partSurfaces, type PartColor } from "./partPaint.ts";
import { normalizePanelPaint, type PanelPaint } from "./panelPaint.ts";

// Three concatenates complete source buffers, including unused vertices.
// Work in vertex IDs, never draw offsets. Do not edit shared attributes or
// trust a loader-provided list of names as proof of a batch's provenance.
type Range = { color: PartColor; start: number; end: number };
function paintRanges(mesh: Mesh, material: string, surfaces: ReturnType<typeof partSurfaces>) {
  const ranges: Range[] = [];
  let shell: { start:number; end:number; toLocal:Matrix4 } | undefined;
  let start = 0;
  for (const source of staticVehicleBatchSources(mesh) ?? [mesh]) {
    const count = source.geometry.attributes.position?.count;
    const hit = surfaces.find(s => s.mesh === source.name && s.material === material &&
      s.vertices === count && s.indices === source.geometry.index?.count);
    const end = start + count;
    if (hit?.roof) {
      // On the Camaro the roof and both front fenders share one body shell.
      // Batching concatenates the vertex buffers and bakes the source matrix.
      if (hit.mesh === "BODY") shell = { start, end,
        toLocal: source === mesh ? new Matrix4() : source.matrix.clone().invert() };
      for (const [a,b] of hit.roof) ranges.push({ color: hit.color, start: start + a, end: start + b });
    } else if (hit) {
      const split = start + (hit.mirrorVertices ?? 0);
      if (split > start) ranges.push({ color: "mirrorCapsColor", start, end: split });
      ranges.push({ color: hit.color, start: split, end });
    }
    start = end;
  }
  if (start === mesh.geometry.attributes.position?.count && ranges.length) return { ranges, shell };
}

// Follow the shoulder down to the arch with a wide slash and a thin pinstripe.
// The inner cut follows the real hood seam. All dimensions are in shell metres.
const fenderMarks = `
  if (avFenderTint.r >= 0.0) {
    float lateral = abs(avFenderPoint.x + .0229);
    float mark = avFenderPoint.z + .62 * (lateral - .76) + .5 * (.93 - avFenderPoint.y) - 1.586;
    float edge = max(.0006, .65 * fwidth(mark));
    float distanceToInk = min(abs(mark) - .064, abs(mark + .106) - .019);
    if (lateral > .70 && avFenderPoint.y > .705 && abs(avFenderPoint.z - 1.5) < .24)
      diffuseColor.rgb = mix(diffuseColor.rgb, avFenderTint, 1.0 - smoothstep(-edge, edge, distanceToInk));
  }
`;

// Follow the existing body material until a part has its own color. Insert
// before the side print, so a door can be repainted without covering vinyl.
// The BRZ spoiler inherits the trunk design unless given a solid override.
export function mountPartPaint(root: Object3D, model: string) {
  const surfaces = partSurfaces(model);
  if (!surfaces.length) return;
  const release: Array<() => void> = [];
  const fenderTint = { value:new Color(-1, -1, -1) };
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
    const fit = paintRanges(mesh, source.name, surfaces);
    if (!fit) return;
    const { ranges } = fit;
    const fender = model === "camaro" ? fit.shell : undefined;
    const paint = source.clone();
    const spoiler = ranges[0].color === "spoilerColor";
    const previous = source.onBeforeCompile;
    const key = source.customProgramCacheKey();
    const single = ranges.length === 1 && ranges[0].start === 0 && ranges[0].end === mesh.geometry.attributes.position.count;
    // These two measured shells include the stalks. Mip filtering at grazing
    // angles blends their paint texels with black trim in the shared atlas.
    const solidCap = model === "camaro" && single && ranges[0].color === "mirrorCapsColor";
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
    if (fender) {
      declarations += "uniform mat4 avShellLocal; varying vec3 avFenderPoint;\n";
      mask += `
        avFenderPoint = vec3(0.0);
        if (gl_VertexID >= ${fender.start} && gl_VertexID < ${fender.end})
          avFenderPoint = (avShellLocal * vec4(position, 1.0)).xyz;
      `;
    }
    paint.customProgramCacheKey = () => key + "|part-coat-" + model + "-" + (solidCap ? "mirror" : mask);
    paint.onBeforeCompile = function(shader, renderer) {
      previous.call(this, shader, renderer);
      Object.assign(shader.uniforms, slots);
      if (fender) {
        shader.uniforms.avFenderTint = fenderTint;
        shader.uniforms.avShellLocal = { value:fender.toLocal };
        shader.fragmentShader = "uniform vec3 avFenderTint; varying vec3 avFenderPoint;\n" + shader.fragmentShader;
      }
      if (mask) {
        shader.vertexShader = declarations + "varying vec3 avPartColor;\n" +
          shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\navPartColor = vec3(-1.0);\n" + mask);
      }
      const coat = model === "camaro" && !solidCap ? `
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
        ${fender ? fenderMarks : ""}
        ${slot}`);
    };
    mesh.material = paint;
    release.push(() => {
      if (mesh.material === paint) mesh.material = source;
      paint.dispose();
    });
  });
  return {
    update(appearance?: PanelPaint & { body?: string }) {
      const colors = normalizePanelPaint(appearance, model);
      if (model === "camaro" && colors.mirrorCapsColor === "factory" &&
          appearance?.body && /^#[\da-f]{6}$/i.test(appearance.body)) {
        colors.mirrorCapsColor = appearance.body;
      }
      if (colors.hoodArt === "spear") {
        fenderTint.value.set(colors.hoodAccent === "factory" ? "#20232a" : colors.hoodAccent);
      } else fenderTint.value.setRGB(-1, -1, -1);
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
