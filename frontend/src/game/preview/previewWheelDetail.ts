import { municipalPreview } from "../../vehicles/municipalPreview.ts";
import { Box3, Matrix4, Mesh, Vector3, type Object3D } from "three";

// Only the garage preview needs a target. These cards have no physics profile.
const frontTires = new Map([
  ["review-hummer-h1", "Tire_FR"],
  ["review-suzuki-gsxr-750", "Tire_F"],
]);

export function frameRim(at: Vector3, radius: number, offset = new Vector3(-2, .2, .48)) {
  return { at, eye: at.clone().add(offset), rise: radius * 3.1, span: radius * 4 };
}

export function previewWheelDetail(id: string, model: Object3D) {
  // Verified municipal exports use a ground origin and centered hub groups.
  // Their authored front axle position already gives the rolling radius.
  if (municipalPreview(id)) {
    const hub = model.getObjectByName("wheel_FL");
    if (!hub || !hub.children.length) return;
    const at = hub.position.clone();
    if (!(at.x < 0 && at.y > 0 && at.z > 0 && Number.isFinite(at.lengthSq()))) return;
    return { wheel: frameRim(at, at.y, new Vector3(-2, .06, .12)) };
  }
  const name = frontTires.get(id);
  const tire = name && model.getObjectByName(name);
  if (!(tire instanceof Mesh)) return;
  const positions = tire.geometry.getAttribute("position");
  if (!positions?.count) return;

  // Include nested fork, slider and wheel transforms. VehiclePreview applies
  // the display scale, recentering and turntable itself when it takes the shot.
  const local = new Matrix4();
  for (let part: Object3D | null = tire; part; part = part.parent) {
    if (part.matrixAutoUpdate) part.updateMatrix();
    local.premultiply(part.matrix);
    if (part === model) break;
  }
  const box = new Box3();
  const vertex = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    box.expandByPoint(vertex.fromBufferAttribute(positions, i).applyMatrix4(local));
  }
  const at = box.getCenter(new Vector3());
  const radius = (box.max.y - box.min.y) / 2;
  if (!(radius > 0 && Number.isFinite(radius + at.lengthSq()))) return;
  // A face-on angle keeps the outside tread of wide tires behind the near plane.
  return { wheel: frameRim(at, radius, new Vector3(-2, .06, .12)) };
}
