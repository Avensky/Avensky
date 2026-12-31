import { Mesh, Raycaster, Vector3, type Intersection, type Object3D } from "three";

function blocksView(object: Object3D, excludedVehicle?: string) {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (!node.visible || node.name === excludedVehicle || node.name.startsWith("hub-avatar-") || node.name === "hub-selected-vehicle"
      || /^(world-builder|layout-authoring|installed-world-reference|chunk-authoring|vehicle-spawn-markers)/.test(node.name)
      || node.type.endsWith("Helper") || node.userData.cameraIgnore === true) return false;
  }
  if (!(object instanceof Mesh)) return false;
  return [object.material].flat().some(material => material.visible && !("wireframe" in material && material.wireframe)
    && (!material.transparent || material.opacity >= .85));
}

/** Bound whole-scene probes to 15 Hz while moving and 8 Hz at rest. Recheck the
 * last blocking mesh directly between probes so approaching a known wall still
 * retracts immediately. Periodic idle probes detect moving parked bodies too.
 * Hero meshes, authoring helpers and transparent markers never block the view.
 */
export class HubCameraObstruction {
  private readonly ray = new Raycaster();
  private readonly direction = new Vector3();
  private readonly hits: Intersection[] = [];
  private readonly candidates: Object3D[] = [];
  private readonly previousTarget = new Vector3();
  private readonly previousEye = new Vector3();
  private lastProbe = -Infinity;
  private objects: Object3D[] | undefined;
  private blocker: Object3D | undefined;
  private carrier: string | undefined;

  invalidate() { this.lastProbe = -Infinity; }

  constrain(target: Vector3, eye: Vector3, objects: Object3D[], now = performance.now(), carrier?: string) {
    const distance = this.direction.copy(eye).sub(target).length();
    if (distance < .15) return eye;
    this.direction.divideScalar(distance);
    this.ray.set(target, this.direction);
    this.ray.near = .06;
    this.ray.far = distance + .3;
    this.hits.length = 0;
    const moved = target.distanceToSquared(this.previousTarget) > .0004 || eye.distanceToSquared(this.previousEye) > .0004;
    const excluded = carrier ? "vehicle-presentation-" + carrier : undefined;
    if (this.objects !== objects || this.carrier !== carrier || now - this.lastProbe >= (moved ? 1000 / 15 : 125)) {
      this.objects = objects;
      this.carrier = carrier;
      this.lastProbe = now;
      this.previousTarget.copy(target);
      this.previousEye.copy(eye);
      this.candidates.length = 0;
      for (const object of objects) object.traverseVisible(child => { if (blocksView(child, excluded)) this.candidates.push(child); });
      this.ray.intersectObjects(this.candidates, false, this.hits);
      this.blocker = undefined;
    } else if (this.blocker && blocksView(this.blocker, excluded)) {
      this.ray.intersectObject(this.blocker, false, this.hits);
    }
    const hit = this.hits.find(value => blocksView(value.object, excluded) && (!carrier || value.instanceId === undefined
      || value.object.userData.cameraVehicleRoster?.[value.instanceId]?.id !== carrier));
    if (hit) {
      this.blocker = hit.object;
      eye.copy(target).addScaledVector(this.direction, Math.max(.12, Math.min(distance, hit.distance - .3)));
    }
    this.hits.length = 0;
    return eye;
  }
}
