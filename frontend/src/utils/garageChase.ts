import { Mesh, Raycaster, Vector3, type Intersection, type Object3D } from "three";

// Only the structural meshes of the fitted home. Casting against the whole
// district (or a box around all three bays) would also close the open doors.
const structure = new Set([
  "back wall", "west", "upper west", "glazing", "transom", "corner", "upper east",
  "exit lintel", "posts", "roof step", "bay piers", "header", "raised shutter",
  "loft", "stair", "weather roof", "roof girder", "garage expansion", "workbench", "tool cabinet",
  "prefab-visual-walls", "prefab-visual-roof", "prefab-visual-floor",
]);
const shells = new Map<Object3D, Mesh[]>();

/** React 19 callback ref. A streamed-out shell must stop blocking immediately. */
export function registerGarageShell(root: Object3D | null) {
  if (!root) return;
  const meshes: Mesh[] = [];
  root.traverse(node => {
    const name = String(node.userData.name ?? node.name).replace(/_/g, " ").replace(/\.\d+$/, "");
    if (node instanceof Mesh && structure.has(name.toLowerCase())) meshes.push(node);
  });
  root.updateWorldMatrix(true, true);
  shells.set(root, meshes);
  return () => { shells.delete(root); };
}

function visibleIn(node: Object3D, scene: Object3D) {
  for (let p: Object3D | null = node; p; p = p.parent) {
    if (!p.visible) return false;
    if (p === scene) return true;
  }
  return false;
}

const up = new Vector3(0, 1, 0);
const probes = [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]] as const;

export class GarageChase {
  private readonly cast = new Raycaster();
  private readonly hits: Intersection[] = [];
  private readonly candidates: Mesh[] = [];
  private readonly center = new Vector3();
  private readonly pivot = new Vector3();
  private readonly direction = new Vector3();
  private readonly right = new Vector3();
  private readonly vertical = new Vector3();
  private readonly probe = new Vector3();
  private reach = Infinity;

  reset() { this.reach = Infinity; }

  private clearDistance(origin: Vector3, vector: Vector3, scene: Object3D) {
    const length = vector.length();
    this.cast.far = length + .2;
    this.cast.set(origin, vector.normalize());
    this.cast.intersectObjects(this.candidates, false, this.hits);
    const hit = this.hits.find(h => visibleIn(h.object, scene));
    this.hits.length = 0;
    return hit ? Math.max(.1, hit.distance - .2) : length;
  }

  constrain(scene: Object3D, position: readonly number[], eye: Vector3, target: Vector3, delta: number) {
    if (!shells.size) return this.reset();
    // Aim the probes from above the chassis, never from the look-ahead point
    // which can already be on the far side of the wall while reversing.
    this.center.fromArray(position);
    this.pivot.copy(this.center);
    this.pivot.y += 1.25;
    const distance = this.direction.subVectors(eye, this.pivot).length();
    if (distance < .2) return this.reset();
    this.direction.divideScalar(distance);
    this.right.crossVectors(this.direction, up).normalize();
    this.vertical.crossVectors(this.right, this.direction);
    let limit = distance;
    this.candidates.length = 0;
    for (const [root, meshes] of shells) {
      if (!visibleIn(root, scene)) continue;
      root.getWorldPosition(this.probe);
      // Skip the fitted property once its bounding sphere is out of reach.
      if (this.probe.distanceToSquared(this.pivot) > (35 + distance) ** 2) continue;
      for (const mesh of meshes) {
        mesh.updateWorldMatrix(true, false);
        this.candidates.push(mesh);
      }
    }
    if (!this.candidates.length) return this.reset();
    for (const [x, y] of probes) {
      // Protect both the optical axis and the corners of the near plane.
      this.probe.copy(this.direction).multiplyScalar(distance)
        .addScaledVector(this.right, x * .16).addScaledVector(this.vertical, y * .16);
      limit = Math.min(limit, this.clearDistance(this.pivot, this.probe, scene));
    }
    // Pull in on the first obstructed frame. Ease only the return, without
    // feeding a corrected eye back into the vehicle follower or saved view.
    if (this.reach < limit) limit = this.reach + (limit - this.reach) * (1 - Math.exp(-10 * Math.max(0, delta)));
    // The high pivot can see over a stair or shutter while the bike itself
    // is still hidden. Check the actual eased eye against the chassis too.
    this.probe.copy(this.pivot).addScaledVector(this.direction, limit).sub(this.center);
    const span = this.probe.length();
    if (span > .1) limit *= Math.min(1, this.clearDistance(this.center, this.probe, scene) / span);
    this.candidates.length = 0;
    if (distance - limit < .001) return this.reset();
    this.reach = limit;
    eye.copy(this.pivot).addScaledVector(this.direction, limit);
    this.pivot.y -= .9;
    target.lerp(this.pivot, 1 - limit / distance);
  }
}
