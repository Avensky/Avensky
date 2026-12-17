import { Matrix4, Vector3, type Object3D, type PerspectiveCamera } from "three";
import { create } from "zustand";

type Target = "cluster" | "console" | "map" | "switches" | "pods";
type Focus = { target: Target | null } & Record<Target, boolean>;
const none: Focus = { target: null, cluster: false, console: false, map: false, switches: false, pods: false };
// This is a transient lens setting. Never persist it in a player's seat profile.
export const useBrzFocus = create<Focus>(() => none);

export function setBrzFocus(target: Target | null) {
  const state = useBrzFocus.getState();
  if (target && !state[target]) return;
  if (target !== state.target) useBrzFocus.setState({ target });
}
export function toggleBrzMap() {
  const { map, target } = useBrzFocus.getState();
  if (!map) return false;
  setBrzFocus(target === "map" ? null : "map");
  return true;
}

export function closeBrzFocus() {
  if (!useBrzFocus.getState().target) return false;
  setBrzFocus(null);
  return true;
}

type Faces = Partial<Record<Target, readonly Vector3[]>>;
type Lens = { x: number; y: number; crop: number };
const home = { x: 0, y: 0, crop: 1 };
let owner: { player: string; root: Object3D; faces: Faces; lens: Lens } | undefined;

export function bindBrzFocus(player: string, root: Object3D, faces: Faces) {
  const rig = { player, root, faces, lens: { ...home } };
  owner = rig;
  useBrzFocus.setState({ ...none, cluster: !!faces.cluster?.length, console: !!faces.console?.length,
    map: !!faces.map?.length, switches: !!faces.switches?.length, pods: !!faces.pods?.length });
  return {
    reset() {
      if (owner !== rig) return;
      closeBrzFocus();
      Object.assign(rig.lens, home);
    },
    dispose() {
      if (owner !== rig) return;
      owner = undefined;
      useBrzFocus.setState(none);
    },
  };
}

const point = new Vector3(), clip = new Matrix4();
// Crop the original projection around the actual glass. This leaves the eye,
// perspective and wheel occlusion alone, including on custom driver profiles.
// The caller reapplies the normal seat framing first, so offsets never accumulate.
export function applyBrzFocus(camera: PerspectiveCamera, player: string, delta: number, reduced: boolean) {
  const rig = owner;
  if (!rig || rig.player !== player) return;
  const target = useBrzFocus.getState().target;
  const { lens } = rig;
  if (!target && lens.crop === 1 && !lens.x && !lens.y) return;
  let x = 0, y = 0, crop = 1;
  const face = target && rig.faces[target];
  if (face?.length) {
    rig.root.updateWorldMatrix(true, false);
    clip.multiplyMatrices(camera.matrixWorldInverse, rig.root.matrixWorld).premultiply(camera.projectionMatrix);
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const corner of face) {
      point.copy(corner).applyMatrix4(clip);
      if (!(point.z > -1 && point.z < 1 && Number.isFinite(point.x + point.y))) {
        closeBrzFocus();
        Object.assign(lens, home);
        return;
      }
      left = Math.min(left, point.x); right = Math.max(right, point.x);
      top = Math.min(top, point.y); bottom = Math.max(bottom, point.y);
    }
    // Allow room for the stack's side keys and the top edge of the gauge binnacle.
    // Map fills the glass. Console includes the side keys, and the switch
    // view includes the key barrel and assist bank in a single shot.
    const map = target === "map", radio = target === "console";
    const width = map ? 1.9 : radio ? 1.32 : 1.72;
    const height = map ? 1.54 : radio ? .96 : 1.14;
    crop = Math.min(1, Math.max(.035, (right - left) / width, (bottom - top) / height));
    x = (left + right) * .25;
    y = -(top + bottom) * .25 + (map ? -.037 : .045) * crop;
  }
  const alpha = reduced ? 1 : 1 - Math.exp(-Math.max(0, Number.isFinite(delta) ? delta : 0) * 17);
  const move = (a: number, b: number) => Math.abs(a - b) < .00003 ? b : a + (b - a) * alpha;
  lens.x = move(lens.x, x); lens.y = move(lens.y, y); lens.crop = move(lens.crop, crop);
  if (lens.crop === 1 && !lens.x && !lens.y) return;
  const { aspect, view } = camera;
  const margin = (1 - lens.crop) * .5;
  const baseX = view?.enabled ? view.offsetX : 0, baseY = view?.enabled ? view.offsetY : 0;
  camera.setViewOffset(aspect, 1, baseX + (lens.x + margin) * aspect, baseY + lens.y + margin,
    aspect * lens.crop, lens.crop);
}
