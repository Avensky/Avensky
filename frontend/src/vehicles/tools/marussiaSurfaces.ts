import { BufferGeometry, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { machineAlloy } from "./fleetFinish.ts";
import { applyFleetSurface, sharedFleetRoughness } from "./fleetMaterialLibrary.ts";

// The Interceptor tread and sidewall are two-channel normals packed in
// alpha/green. Reading RGB as XYZ makes flat rubber face away from the light.
function fitRubber(material: MeshStandardMaterial) {
  applyFleetSurface(material, "tire-rubber");
  material.roughnessMap = sharedFleetRoughness("rubber-micrograin");
  if (!material.normalMap) return;
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|interceptor-tire-ag";
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      #ifdef USE_NORMALMAP_TANGENTSPACE
        vec2 treadXY = texture2D(normalMap, vNormalMapUv).ag * 2.0 - 1.0;
        float treadZ = sqrt(max(.001, 1.0 - dot(treadXY, treadXY)));
        normal = normalize(tbn * vec3(treadXY * normalScale, treadZ));
      #else
        #include <normal_fragment_maps>
      #endif
    `);
  };
}

function retainedFaces(geometry: BufferGeometry, decal: (vertex: number) => boolean) {
  const index = geometry.index!;
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (!(decal(a) && decal(b) && decal(c))) keep.push(a, b, c);
  }
  return keep;
}

// These meshes include real fasteners, the fuel filler and headlamp hardware.
// Only drop complete decal islands, never a shared material or a whole panel.
function withoutEmblems(geometry: BufferGeometry, enforcer: boolean) {
  const { index, attributes: { position: p, uv } } = geometry;
  if (!index || !uv || p?.count !== (enforcer ? 526 : 152)) return;
  const keep = retainedFaces(geometry, i => {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
    // Wheel labels can already have moved onto their individual carriers.
    if (enforcer) return z > 2.1 || uv.getX(i) < .75 || (z > .48 && z < .51);
    return z < -1.5 || z > 2 || (x > .98 && y < 0);
  });
  if (keep.length === (enforcer ? 702 : 78) && keep.length < index.count)
    return geometry.clone().setIndex(keep);
}

// The Enforcer's raised rear lettering shares a swatch mesh with the exhaust
// and other hardware. Only remove the known chrome islands below the louvers.
const deckVariants = new WeakMap<BufferGeometry, BufferGeometry>();
function withoutDeckLettering(geometry: BufferGeometry) {
  const cached = deckVariants.get(geometry);
  if (cached) return cached;
  const { index, attributes: { position: p, uv } } = geometry;
  if (index?.count !== 49461 || p?.count !== 20373 || uv?.count !== p.count || geometry.groups.length) return;
  const keep = retainedFaces(geometry, i => {
    const y = p.getY(i), z = p.getZ(i), v = uv.getY(i);
    return Math.abs(p.getX(i)) < .115 && y > .315 && y < .335 && z > -1.845 && z < -1.815 && v > .09 && v < .095;
  });
  if (index.count - keep.length !== 246 * 3) return;
  // The wheel-well fitter already shares these 20k vertices. Share a filtered
  // index with the same lifetime so each preview doesn't copy the whole body.
  const variant = new BufferGeometry().setIndex(keep);
  for (const [name, attribute] of Object.entries(geometry.attributes)) variant.setAttribute(name, attribute);
  deckVariants.set(geometry, variant);
  function release() {
    deckVariants.delete(geometry);
    geometry.removeEventListener("dispose", release);
    variant.dispose();
  }
  geometry.addEventListener("dispose", release);
  return variant;
}

/** Install after fitting the wheel wells. Runtime wheel carriers live outside
 * the body tree. Keep the factory slot names so the wheel picker still works. */
export function fitMarussiaSurfaces(model: string, root: Object3D, carriers: readonly (Object3D | null)[] = []) {
  const enforcer = model === "enforcer";
  if (!enforcer && model !== "interceptor") return;
  const owned = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const restore: (() => void)[] = [];
  const visit = (node: Object3D) => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const source = node.material;
    const name = source.name;
    const deck = enforcer && node.name === "Mesh020" && name === "swatch";
    const badge = enforcer ? node.name === "Mesh020_3" && name === "badges" : node.name === "Mesh083_5" && name === "Badges";
    if (deck || badge) {
      const original = node.geometry;
      const clean = deck ? withoutDeckLettering(original) : withoutEmblems(original, enforcer);
      if (!clean) return;
      node.geometry = clean;
      restore.push(() => {
        if (node.geometry === clean) node.geometry = original;
        if (!deck) clean.dispose();
      });
      return;
    }
    if (enforcer && name === "badges" && /^(SPIN|CALIPER)_[FR][LR]_badge$/.test(node.name)) {
      const visible = node.visible;
      node.visible = false;
      restore.push(() => { node.visible = visible; });
      return;
    }

    const grille = enforcer && ((node.name === "Mesh020_10" && name === "grille_A")
      || (node.name === "Mesh020_11" && name === "grille_B"));
    const wheel = !enforcer && /^SPIN_[FR][LR]_GEO$/.test(node.parent?.name ?? "");
    const rubber = wheel && name === "TireRubber_Iner:_2B_C1_9A1";
    const cap = wheel && name === "Iner:_A4_AC_02";
    const alloy = wheel && (name === "Rim" || name === "Rim2");
    if (!grille && !rubber && !cap && !alloy) return;
    let local = owned.get(source);
    if (!local) {
      local = source.clone();
      local.onBeforeCompile = source.onBeforeCompile;
      local.customProgramCacheKey = source.customProgramCacheKey;
      if (grille) {
        // Cutout mips expose pale texels on both bumpers and the rear corners.
        // Use the mesh pattern as dark-on-black relief over a closed backing.
        local.color.set(0x151a20);
        local.alphaTest = 0;
        local.normalMap = null;
        local.metalness = .06;
        local.roughness = .72;
      } else if (rubber) {
        fitRubber(local);
      } else {
        // Replace the two flat grey/ochre rim strips and branded hub normals.
        local.map = local.normalMap = null;
        applyFleetSurface(local, cap ? "rim-painted" : "rim-alloy");
        local.roughnessMap = sharedFleetRoughness("brushed-alloy");
        if (alloy) machineAlloy(local);
      }
      owned.set(source, local);
    }
    node.material = local;
    restore.push(() => { if (node.material === local) node.material = source; });
  };
  root.traverse(visit);
  for (const carrier of carriers) carrier?.traverse(visit);
  if (!restore.length) return;
  return () => {
    for (const undo of restore) undo();
    restore.length = 0;
    for (const material of owned.values()) material.dispose();
    owned.clear();
  };
}

// Called on fresh, unshared trim only, before the cache serves traffic or
// garage previews. LODs bake the grille and alloy colors into vertex RGB.
export function prepareMarussiaFleetTrim(model: string, geometry: BufferGeometry) {
  const enforcer = model === "enforcer";
  if (!enforcer && model !== "interceptor") return;
  const { index, attributes: { position: p, color } } = geometry;
  if (!index || !p || !color || color.count !== p.count) return;
  const decals = new Set<number>();
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
    const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
    if (enforcer) {
      if (x < .05 && y > .32 && y < .395 && z > 2.11) decals.add(i);
      if (r !== g || r !== b) continue;
      if (x < .115 && y > .94 && y < .96 && z > -1.845 && z < -1.815 && r > .98) decals.add(i);
      const front = x < .745 && y > .19 && y < .6 && z > 1.77 && r > .14;
      // The nearby chrome and reflector vertices are off-white, unlike grille_B.
      const bumper = x < .895 && y > .28 && y < .71 && z > -2.11 && z < -1.87 && r === 1;
      const louvers = x < .13 && y > .94 && y < 1.07 && z > -1.65 && z < -1.12 && r > .9;
      if (front || bumper || louvers) color.setXYZ(i, .007, .01, .014);
    } else {
      if (x > .18 && x < .442 && y > .706 && y < .78 && z < -2.105 && r > .02 && r < .06) decals.add(i);
      const front = z > 0;
      const radial = Math.hypot(y - (front ? .313 : .33), z - (front ? 1.301 : -1.38));
      if (x > .84 && x < 1.01 && radial < .25 && r > .25 && r < .28 && g > .17 && g < .21 && b < .09)
        color.setXYZ(i, .25, .305, .37);
    }
  }
  if (decals.size) {
    const keep = retainedFaces(geometry, i => decals.has(i));
    if (keep.length < index.count) geometry.setIndex(keep);
  }
}
