import { Mesh, MeshStandardMaterial, type Object3D } from "three";

// Both Spec C releases use the same indexed geometry. The material shared by
// the two doors also covers their hinges, the hood louvers and the lamp pod.
// Keep the non-painted islands separate when applying a custom finish.
type Panel = [vertices: number, indices: number, painted: number, shell?: (i: number, u: number, v: number) => boolean];
const door: Panel = [313, 1170, 552, i => i >= 154 && i < 269];
const mirror: Panel = [168, 630, 504, i => i >= 3 && i < 127];
const panels = new Map<string, Panel>([
  ["x0_bonnet", [585, 2436, 1440, i => i >= 104 && i <= 382 || i >= 583]],
  ["x0_boot", [333, 1194, 996, i => i < 272]],
  // Atlas coordinates on the 1024-wide road texture. The source is double size.
  ["x0_bumper_fl", [585, 1728, 540, (_, u, v) => u > 920 && v > 460 && v < 546]],
  ["x0_bumper_fm", [1214, 3690, 3288, (_, _u, v) => v > 400]],
  ["x0_bumper_fr", [588, 1728, 540, (_, u, v) => u > 590 && u < 690 && v > 460 && v < 546]],
  ["x0_door_fl", door], ["x0_door_fr", door],
  ["x0_light_rig_pod_fl", [753, 3222, 0, () => false]],
  ["x0_main_body", [2162, 9072, 9072]],
  ["x0_spoiler_b", [169, 756, 756]],
  ["x0_wing_fl", [335, 1410, 1410]], ["x0_wing_fr", [336, 1410, 1410]],
  ["x0_wing_mirror_l", mirror], ["x0_wing_mirror_r", mirror],
]);

function partition(mesh: Mesh, [vertices, indices, painted, shell]: Panel) {
  const { attributes: { position, uv }, index, groups } = mesh.geometry;
  if (groups.length || position?.count !== vertices || uv?.count !== vertices || index?.count !== indices) return;
  const paint: number[] = [], trim: number[] = [];
  if (shell) {
    const body = Array.from({ length: vertices }, (_, i) => shell(i, uv.getX(i) * 1024, uv.getY(i) * 1024));
    for (let i = 0; i < indices; i += 3) {
      const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
      if (a >= vertices || body[a] !== body[b] || body[a] !== body[c]) return;
      (body[a] ? paint : trim).push(a, b, c);
    }
    if (paint.length !== painted) return;
  }
  return { mesh, paint, trim };
}

// The raised trunk script shares one draw with the key cylinder. Keep both
// sections of the cylinder only when the whole measured layout still matches.
function removeTrunkScript(boot: Mesh) {
  const siblings = boot.parent?.children.filter(child => child.name === "x0_boot_1");
  const mesh = siblings?.length === 1 && siblings[0];
  if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== "mat_0") return;
  const original = mesh.geometry;
  const { attributes: { position }, index, groups, drawRange } = original;
  if (position?.count !== 466 || index?.count !== 1035 || groups.length || drawRange.start || drawRange.count < 1035) return;
  const cylinder: number[] = [];
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i), x = position.getX(v), y = position.getY(v), z = position.getZ(v);
    const lock = (i >= 150 && i < 174) || i >= 975;
    if (lock) {
      if (!(x > -.304 && x < -.263 && y > -.309 && y < -.269 && z > -.739 && z < -.731)) return;
      cylinder.push(v);
    } else if (!(x > .204 && x < .382 && y > -.300 && y < -.278 && z > -.740 && z < -.722)) return;
  }
  const replacement = original.clone().setIndex(cylinder);
  mesh.geometry = replacement;
  return () => {
    if (mesh.geometry === replacement) mesh.geometry = original;
    replacement.dispose();
  };
}

export function cleanRallyFinish(id: string, root: Object3D) {
  if (id !== "review-wrx-sti-spec-c") return;
  const parts = new Map<string, Mesh>();
  let duplicate = false;
  root.traverse(node => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial) || node.material.name !== "mat_1") return;
    const name = node.parent?.name ?? "";
    if (parts.has(name)) duplicate = true;
    parts.set(name, node);
  });
  if (duplicate || parts.size !== panels.size) return;
  const source = parts.get("x0_main_body")?.material;
  if (!(source instanceof MeshStandardMaterial) || !source.map || !source.normalMap || source.transparent) return;
  const pieces = [...panels].map(([name, panel]) => {
    const mesh = parts.get(name);
    if (mesh?.material === source) return partition(mesh, panel);
  });
  if (!pieces.every(piece => piece !== undefined)) return;
  // Keep engine, grille and trim materials on their original atlas.
  const coat = source.clone();
  coat.map = null;
  coat.color.set("#404955");
  const detail = coat.clone();
  detail.name = "Rally graphite trim";
  detail.color.set("#202329");
  detail.roughness = .58;
  const boot = parts.get("x0_boot")!;
  const restoreScript = removeTrunkScript(boot);
  const deck = coat.clone();
  // The trunk samples engine hardware from the normal atlas. Use the
  // authored panel normals, including on the player's paint copy.
  deck.normalMap = null;
  // Only the main body reaches this far back in its local coordinates.
  // Fade out the same misplaced relief around the rear lamp surrounds.
  coat.customProgramCacheKey = () => "spec-c-rear-finish-v1";
  coat.onBeforeCompile = shader => {
    shader.vertexShader = "varying float panelZ;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n panelZ = position.z;");
    shader.fragmentShader = "varying float panelZ;\n" + shader.fragmentShader.replace(
      "#include <normal_fragment_maps>", `vec3 panelNormal = normal;
      #include <normal_fragment_maps>
      normal = normalize(mix(panelNormal, normal, smoothstep(-1.86, -1.65, panelZ)));`);
  };
  const changes = pieces.map(({ mesh, paint, trim }) => {
    const original = mesh.geometry;
    mesh.material = mesh === boot ? deck : trim.length && !paint.length ? detail : coat;
    if (paint.length && trim.length) {
      const painted = original.clone().setIndex(paint);
      const fixed = new Mesh(original.clone().setIndex(trim), detail);
      fixed.castShadow = mesh.castShadow;
      fixed.receiveShadow = mesh.receiveShadow;
      mesh.geometry = painted;
      mesh.add(fixed);
      return () => {
        fixed.removeFromParent();
        fixed.geometry.dispose();
        if (mesh.geometry === painted) mesh.geometry = original;
        painted.dispose();
      };
    }
  });
  return () => {
    if (!changes.length) return;
    for (const restore of changes.splice(0)) restore?.();
    restoreScript?.();
    for (const mesh of parts.values()) {
      if (mesh.material === coat || mesh.material === detail || mesh.material === deck) mesh.material = source;
    }
    deck.dispose();
    detail.dispose();
    coat.dispose();
  };
}
