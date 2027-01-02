import { workShellSource } from "./workShell.ts";
import { miataFitId } from "../miataBase.ts";
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D } from "three";
import { mirrorParts } from "../cockpit/mirrorParts.ts";
import { faces, matchesMirrorFace, mirrorFits, type MirrorFit } from "./mirrorFits.ts";
import { mirrorGlass } from "./fleetReflections.ts";

// Mark the exact triangles in a shared trim draw without moving their indices.
// One byte per vertex follows any subsequent door, steering or damage split.
function matches(g: BufferGeometry, fit: MirrorFit) {
  const p = g.attributes.position;
  const first = fit.ranges[0][0] * 3;
  if (!p || (fit.vertices && p.count !== fit.vertices) || (g.index?.count ?? 0) !== fit.count ||
      (g.index?.getX(first) ?? first) !== fit.vertex || fit.vertex >= p.count) return false;
  return fit.point.every((n, i) => Math.abs(p.getComponent(fit.vertex, i) - n) < .0001);
}

// Two previews can use the same immutable cabin or door. Share the extra
// attribute just like the original geometry, but keep shader hooks local.
type Inlay = { geometry: BufferGeometry; users: number };
const inlays = new WeakMap<BufferGeometry, Map<MirrorFit | undefined, Inlay>>();

function acquirePane(base: BufferGeometry, fit?: MirrorFit) {
  const variants = inlays.get(base) ?? new Map<MirrorFit | undefined, Inlay>();
  let entry = variants.get(fit);
  if (!entry) {
    const mask = new Uint8Array(base.attributes.position.count);
    for (const [first, end] of fit?.ranges ?? []) {
      if (end * 3 > (base.index?.count ?? mask.length)) return;
      for (let i = first * 3; i < end * 3; i++) mask[base.index?.getX(i) ?? i] = 1;
    }
    const geometry = new BufferGeometry();
    for (const [name, attr] of Object.entries(base.attributes)) geometry.setAttribute(name, attr);
    geometry.setIndex(base.index);
    geometry.setDrawRange(base.drawRange.start, base.drawRange.count);
    geometry.groups = base.groups.slice();
    geometry.setAttribute("mirrorPane", new BufferAttribute(mask, 1));
    entry = { geometry, users: 0 };
    variants.set(fit, entry);
    inlays.set(base, variants);
  }
  const owned = entry;
  owned.users++;
  return {
    geometry: owned.geometry,
    release() {
      if (--owned.users > 0) return;
      variants.delete(fit);
      if (!variants.size) inlays.delete(base);
      owned.geometry.dispose();
    },
  };
}

function maskedTrim(mesh: Mesh, source: MeshStandardMaterial, fit: MirrorFit, batch: boolean) {
  const trim = source.clone();
  const original = source.onBeforeCompile, key = source.customProgramCacheKey();
  trim.customProgramCacheKey = () => key + "|mirror-inlay";
  trim.userData.mirrorMask = "vMirrorPane";
  trim.onBeforeCompile = function (shader, renderer) {
    original.call(this, shader, renderer);
    shader.vertexShader = "attribute float mirrorPane; varying float vMirrorPane;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvMirrorPane = mirrorPane;");
    shader.fragmentShader = "varying float vMirrorPane;\n" +
      shader.fragmentShader.replace("#include <alphatest_fragment>", `
        if (vMirrorPane > .99) diffuseColor.a = 1.;
        #include <alphatest_fragment>
      `).replace("#include <lights_physical_fragment>", `
        if (vMirrorPane > .99) {
          diffuseColor.rgb = vec3(.74, .82, .89);
          metalnessFactor = .96;
          roughnessFactor = .055;
          normal = nonPerturbedNormal;
          totalEmissiveRadiance = vec3(0.);
        }
        #include <lights_physical_fragment>
      `);
  };
  // The GR Supra batches the belt, wing and side trim in one draw. Keep
  // sibling buffers compatible with a zero mask on the non-reflective parts.
  const group = batch && mesh.parent ? mesh.parent.children : [mesh];
  const undo: (() => void)[] = [];
  for (const child of group) {
    if (!(child instanceof Mesh) || child.material !== source) continue;
    const saved: BufferGeometry = child.geometry;
    const pane = acquirePane(saved, child === mesh ? fit : undefined);
    if (!pane) continue;
    child.geometry = pane.geometry;
    child.material = trim;
    undo.push(() => {
      if (workShellSource(child.geometry) === pane.geometry) child.geometry = saved;
      if (child.material === trim) child.material = source;
      pane.release();
    });
  }
  return () => {
    for (const release of undo) release();
    trim.dispose();
  };
}

// Removing the Sierra's raised chrome lettering omits 3779 triangles
// before the mirror faces. Both exports retain the same vertices.
const sierraFits: readonly MirrorFit[] = [
  ...mirrorParts.sierra,
  // Separating the wheel removes 52 triangles after the centre pane.
  { ...mirrorParts.sierra[0], count: 2451 },
  { ...mirrorParts.sierra[1], count: 18597, ranges: [[4506,4559],[6156,6199]] },
];

// The rear bumper of the A80 shares its material name with both doors.
// Only a measured door can receive a mirror mask. The cockpit can also
// present a pre-separated pane in its own independently aimed assembly.
export function fitVehicleMirrors(root: Object3D, id: string) {
  const model = id === "stage-supra-1998" ? "supra-1998" : miataFitId(id);
  const layouts: readonly MirrorFit[] | undefined = model === "sierra" ? sierraFits
    : model === "supra-1998" ? mirrorFits["stage-supra-1998"]
    : Object.hasOwn(mirrorFits, model) ? mirrorFits[model]
    : Object.hasOwn(mirrorParts, model) ? mirrorParts[model as keyof typeof mirrorParts] : undefined;
  const dedicated = faces.get(model);
  if (!dedicated && !layouts) return;
  const undo: (() => void)[] = [];
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || ("isSkinnedMesh" in mesh && model !== "review-w09-wrecker") ||
        !mesh.visible || mesh.geometry.groups.length || Array.isArray(mesh.material)) return;
    const source = mesh.material, g: BufferGeometry = mesh.geometry;
    if (source.userData.mirrorFace || source.userData.mirrorMask || g.hasAttribute("mirrorPane")) return;
    const paneFit = dedicated?.some(face => matchesMirrorFace(mesh, face));
    if (!(source instanceof MeshStandardMaterial) && !(paneFit && source instanceof MeshBasicMaterial)) return;
    const layout = layouts?.find(part => part.material === source.name &&
      (!part.mesh || mesh.name === part.mesh) && matches(g, part));
    const all = layout && layout.ranges.reduce((n, [a, b]) => n + 3 * (b - a), 0) ===
      (g.index?.count ?? g.attributes.position.count);
    if (layout && !all && source instanceof MeshStandardMaterial) {
      const restore = maskedTrim(mesh, source, layout, model === "supra" && layout.count === 83676);
      if (restore) undo.push(restore);
      return;
    }
    if (!all && mesh.parent?.name !== "cabin-mirror-glass" && !paneFit) return;
    const pane = mirrorGlass(source.name, !g.hasAttribute("normal"));
    mesh.material = pane;
    undo.push(() => {
      if (mesh.material === pane) mesh.material = source;
      pane.dispose();
    });
  });
  if (undo.length) return () => { for (const release of undo.splice(0)) release(); };
}
