import { type BufferGeometry, Color, type MeshStandardMaterial, Vector3 } from "three";
import type { HairPalette } from "./hairColors";

// RCut_08 uses two concentric tubes and two crossed strand cards per loc.
// Follow index connectivity so the fit survives meshoptimizer vertex reordering.
function frontIslands(source: BufferGeometry, origin: Vector3) {
  const index = source.index, position = source.getAttribute("position"), uv = source.getAttribute("uv");
  if (!index || index.count % 3 || position?.itemSize !== 3 || uv?.itemSize !== 2 || uv.count !== position.count) return;
  const parent = Int32Array.from({ length: position.count }, (_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (Math.min(a, b, c) < 0 || Math.max(a, b, c) >= parent.length) return;
    const first = root(a);
    parent[root(b)] = parent[root(c)] = first;
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < parent.length; i++) {
    const id = root(i);
    let group = groups.get(id);
    if (!group) groups.set(id, group = []);
    group.push(i);
  }

  const islands = [];
  const vertex = new Vector3();
  for (const ids of groups.values()) {
    // The loose bundle behind the tie never reaches forward of this plane.
    if (!ids.some(i => position.getZ(i) > origin.z + .045)) continue;
    if (ids.length !== 39 && ids.length !== 99) return;
    const width = ids.length === 39 ? 3 : 7;
    ids.sort((a, b) => uv.getY(b) - uv.getY(a)); // highest V at the forehead
    const centers = Array.from({ length: 12 }, (_, row) => {
      const center = new Vector3();
      for (let i = 0; i < width; i++) center.add(vertex.fromBufferAttribute(position, ids[row * width + i]));
      return center.divideScalar(width).sub(origin);
    });
    const core = width === 7 && ids.some(i => uv.getX(i) < .35);
    islands.push({ ids, width, centers, core });
  }
  return islands;
}

// Desired center clearance (m) from hairline to crown. Sink the transparent
// starting ring just enough for the first visible fibers to meet the skin.
const swept = [-.003, .003, .0055, .006, .006, .0055, .005, .0045];
const temples = [-.003, .0035, .009, .014, .018];

export function fitTiedLocs(source: BufferGeometry, origin: Vector3, radius: (unit: Vector3) => number, sourceOrigin: Vector3) {
  const islands = frontIslands(source, sourceOrigin);
  if (islands?.length !== 68) return;
  const cores = islands.filter(island => island.core);
  if (cores.length !== 17) return;
  const position = source.getAttribute("position"), moved = position.clone();
  const unit = new Vector3(), vertex = new Vector3(), delta = new Vector3();
  // Move the entire tied bundle between bind-space head centers first.
  // Keep every ring intact, then fit the roots to the destination skin.
  if (origin !== sourceOrigin) {
    delta.subVectors(origin, sourceOrigin);
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).add(delta);
      moved.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }
  }
  for (const island of islands) {
    // Match each shell and card to its tube by the path of the loc. Translate
    // entire rings together so a thinner fit keeps the original cross section.
    const distance = (core: typeof island) => core.centers[3].distanceToSquared(island.centers[3])
      + core.centers[6].distanceToSquared(island.centers[6]);
    const { centers } = cores.reduce((best, next) => distance(next) < distance(best) ? next : best);
    const hanging = centers[6].y < 0;
    const profile = hanging ? temples : swept;
    const side = Math.sign(centers[0].x);
    // Bring both hanging locs back toward the temples. Translate the free
    // length rigidly, including its end cap, so its curve is preserved.
    const rows = hanging ? profile.length + 1 : centers.length;
    for (let row = 0; row < rows; row++) {
      const free = hanging && row === profile.length;
      const center = centers[row];
      delta.set(0, 0, 0);
      if (hanging) delta.set(side * .004, 0, -.021);
      if (!free) {
        unit.copy(center).add(delta);
        const length = unit.length();
        unit.normalize();
        const skin = radius(unit);
        if (!(skin > 0) || !Number.isFinite(skin)) return;
        // Keep a little of the original variation under the tie.
        const gap = length - skin;
        const target = profile[row] ?? .0045 + .35 * Math.max(0, gap - .0045);
        delta.addScaledVector(unit, target - gap);
      }
      const end = free ? island.ids.length : (row + 1) * island.width;
      for (let k = row * island.width; k < end; k++) {
        const i = island.ids[k];
        vertex.fromBufferAttribute(moved, i).add(delta);
        moved.setXYZ(i, vertex.x, vertex.y, vertex.z);
      }
    }
  }
  return moved;
}

// The locs form a narrow crest. Add cropped fibers on the existing skin,
// following Rook's painted undercut or Vesper's own hairline.
export function prepareTiedLocsFade(material: MeshStandardMaterial, vesper = false) {
  const visible = { value: 1 };
  const originalRoot = "#412d24";
  const tint = { value: new Color(originalRoot) }, base = new Color();
  const previous = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|tied-locs-fade-v1-${vesper}`;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.avenskyLocRoot = tint;
    shader.uniforms.avenskyLocVisible = visible;
    shader.vertexShader = "varying vec3 vLocBind;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
      vLocBind = position - ${vesper ? "vec3(0., 1.575, .016)" : "vec3(-.0016, 1.682, .053)"};`,
    );
    shader.fragmentShader = "varying vec3 vLocBind;\nuniform vec3 avenskyLocRoot;\nuniform float avenskyLocVisible;\n"
      + shader.fragmentShader.replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        #ifdef USE_MAP
          // Rook has a pre-painted undercut. On Vesper, start the taper
          // above the ears and curve it down behind them toward the neck.
          ${vesper ? `
          float back = 1.0 - smoothstep(-.074, -.023, vLocBind.z);
          float temple = smoothstep(-.008, .014, vLocBind.z) * (1.0 - smoothstep(.015, .038, vLocBind.z));
          float edge = .003 + .035 * smoothstep(.014, .072, vLocBind.z) - .014 * temple - .057 * back;
          float fade = smoothstep(edge - .007, edge + .010, vLocBind.y);
          fade *= .72 + .28 * smoothstep(edge, edge + .030, vLocBind.y);` : `
          float nape = (1.0 - smoothstep(-.031, -.012, vLocBind.z)) * smoothstep(-.067, -.048, vLocBind.y);
          float edge = -.009 + .034 * smoothstep(.042, .072, vLocBind.z);
          float fade = max(nape, smoothstep(edge - .002, edge + .012, vLocBind.y))
                     * (1.0 - smoothstep(.054, .12, sampledDiffuseColor.r));`}
          fade *= avenskyLocVisible;
          vec2 grid = vMapUv * vec2(520.0, 238.0);
          vec2 footprint = fwidth(grid);
          float detail = 1.0 - smoothstep(.45, 1.6, max(footprint.x, footprint.y));
          if (fade > 0.0) {
            // Jitter and tilt each short stroke in stable skin UVs. Blend to
            // average coverage below pixel scale to prevent distant shimmer.
            grid.y += fract(floor(grid.x) * .618034);
            vec3 h = fract(floor(grid).xyx * vec3(.1031, .1030, .0973));
            h += dot(h, h.yzx + 33.33);
            vec2 seed = fract((h.xx + h.yz) * h.zy);
            vec2 strand = fract(grid) - .5 - (seed - .5) * vec2(.64, .42);
            strand.x += strand.y * (.37 * sign(vLocBind.x) + .67 * (seed.y - .5));
            float fiber = 1.0 - smoothstep(.55, 1.25, length(strand * vec2(6.5, 2.8)));
            float density = mix(.14, fiber, detail);
            diffuseColor.rgb = mix(diffuseColor.rgb, avenskyLocRoot * (1.0 - .48 * density),
                                   fade * (${vesper ? ".88 + .12" : ".32 + .56"} * density));
            roughnessFactor = mix(roughnessFactor, max(roughnessFactor, .87), fade);
          }
        #endif
      `);
  };
  material.needsUpdate = true;
  return {
    setVisible: (enabled: boolean) => { visible.value = Number(enabled); },
    setPalette: (palette: HairPalette, original = false) => {
      if (original) tint.value.set(originalRoot);
      else tint.value.set(palette.roots).lerp(base.set(palette.base), .24);
    },
  };
}
