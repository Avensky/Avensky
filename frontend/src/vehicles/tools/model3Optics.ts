import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { clearLamp } from "./fleetFinish.ts";

const realistic = "review-model-3-realistic-graphics";
type Role = "clear" | "rear" | "reflector" | "projector" | "tail" | "signal";
type Part = [slot: string, vertices: number, indices: number, role: Role];

// The donor's four covers share a dark 32px map. Other unrelated parts
// also share the rear chrome slot and the signal atlas. Bind by draw.
const parts = new Map<string, Part>([
  ["Object_425", ["tembus_red.0", 3078, 17304, "clear"]],
  ["Object_441", ["tembus_red.0", 1574, 8976, "rear"]],
  ["Object_279", ["tembus_red.0", 1438, 8184, "rear"]],
  ["Object_98", ["tembus_red.0", 427, 2304, "rear"]],
  ["Object_95", ["aluminium_light.0", 2644, 14508, "reflector"]],
  ["Object_66", ["back_chrome_light.0", 3078, 17604, "reflector"]],
  ["Object_267", ["back_chrome_light.0", 2710, 15552, "reflector"]],
  ["Object_84", ["right_front_light", 170, 879, "projector"]],
  ["Object_86", ["left_front_light", 167, 858, "projector"]],
  ["Object_72", ["right_rear_light", 1162, 6432, "tail"]],
  ["Object_270", ["right_rear_light", 327, 1776, "tail"]],
  ["Object_273", ["left_rear_light", 327, 1776, "tail"]],
  ["Object_75", ["breaklight_l", 302, 1632, "tail"]],
  ["Object_92", ["breaklight_l", 413, 2436, "tail"]],
  ["Object_261", ["indicator_rr", 173, 936, "signal"]],
  ["Object_264", ["indicator_lr", 173, 936, "signal"]],
]);

function roleOf(mesh: Mesh) {
  const part = parts.get(mesh.name);
  if (part && mesh.material instanceof MeshStandardMaterial && mesh.material.name === part[0] &&
      mesh.geometry.getAttribute("position")?.count === part[1] && mesh.geometry.index?.count === part[2])
    return part[3];
}

// Resolve the scene which loaded, including a failed upgrade or local import.
// Only called while mounting a model or changing paint, never on a frame.
export function model3VisualId(id: string, root?: Object3D) {
  if (id !== "review-model-3-standard-source" || !root) return id;
  const cover = root.getObjectByName("Object_425");
  return cover instanceof Mesh && roleOf(cover) === "clear" ? realistic : id;
}

export function model3Optic(id: string, mesh: Mesh) {
  if (id !== realistic) return;
  const role = roleOf(mesh);
  if (!role || !(mesh.material instanceof MeshStandardMaterial)) return;
  const lens = mesh.material.clone();
  // The donor emits on just the left projector and right tail even when
  // parked. Only the existing measured lamp overlay should power the lights.
  lens.emissive.set(0);
  lens.emissiveMap = null;
  lens.map = null;
  if (role === "clear" || role === "rear") {
    clearLamp(lens);
    if (role === "rear") {
      lens.color.set("#bb1730");
      lens.opacity = .22;
    }
  } else {
    lens.color.set(role === "tail" ? "#b80d20" : role === "signal" ? "#ed9228" :
      role === "reflector" ? "#b9c5d1" : "#d9e9ff");
    lens.roughness = role === "reflector" ? .18 : .12;
    lens.metalness = role === "reflector" ? .81 : role === "projector" ? .56 : .22;
  }
  return lens;
}
