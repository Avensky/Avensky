import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { withReflector } from "./lampReflector.ts";
import { lampHardware } from "./lampHardware.ts";

const standard = "review-model-3-standard-source";
const realistic = "review-model-3-realistic-graphics";
type Role = "passive" | "clear" | "rear" | "reflector" | "projector" | "tail" | "signal";
type Insert = 3 | 6 | 14 | "outer" | "left" | "right" | "bar";
type Part = [slot: string, vertices: number, indices: number, role: Role, insert?: Insert];

// The donor's four covers share a dark 32px map. Other unrelated parts
// also share the rear chrome slot and the signal atlas. Bind by draw.
const parts = new Map<string, Part>([
  ["Object_425", ["tembus_red.0", 3078, 17304, "clear"]],
  ["Object_441", ["tembus_red.0", 1574, 8976, "rear"]],
  ["Object_279", ["tembus_red.0", 1438, 8184, "rear"]],
  ["Object_98", ["tembus_red.0", 427, 2304, "rear"]],
  // The side and bumper reflectors are passive even when the donor bakes in light.
  ["Object_69", ["pantulans.0", 282, 1488, "passive"]],
  ["Object_438", ["light_pantulan.0", 338, 1776, "passive"]],
  ["Object_95", ["aluminium_light.0", 2644, 14508, "reflector"]],
  ["Object_66", ["back_chrome_light.0", 3078, 17604, "reflector"]],
  ["Object_267", ["back_chrome_light.0", 2710, 15552, "reflector"]],
  // Both upper light guides and lower fog strips use the same slot.
  ["Object_81", ["foglight_l", 787, 4560, "reflector", 14]],
  ["Object_78", ["foglight_r", 787, 4560, "reflector", 14]],
  ["Object_416", ["foglight_l", 208, 1152, "reflector", 3]],
  ["Object_413", ["foglight_r", 208, 1152, "reflector", 3]],
  ["Object_104", ["indicator_lf", 181, 924, "reflector", 6]],
  ["Object_107", ["indicator_rf", 181, 924, "reflector", 6]],
  ["Object_422", ["indicator_lf", 308, 1740, "reflector", 6]],
  ["Object_419", ["indicator_rf", 308, 1740, "reflector", 6]],
  ["Object_84", ["right_front_light", 170, 879, "projector"]],
  ["Object_86", ["left_front_light", 167, 858, "projector"]],
  ["Object_72", ["right_rear_light", 1162, 6432, "tail", "outer"]],
  ["Object_270", ["right_rear_light", 327, 1776, "tail", "right"]],
  ["Object_273", ["left_rear_light", 327, 1776, "tail", "left"]],
  ["Object_75", ["breaklight_l", 302, 1632, "tail"]],
  ["Object_92", ["breaklight_l", 413, 2436, "tail"]],
  ["Object_261", ["indicator_rr", 173, 936, "signal"]],
  ["Object_264", ["indicator_lr", 173, 936, "signal"]],
  ["Object_276", ["revlight_L", 346, 1872, "reflector", "bar"]],
]);

const fallback = new Map<string, Part>([
  ["AL_UNCLASSIFIED_00003", ["AL_MATERIAL_00001", 787, 4560, "reflector", 14]],
  ["AL_UNCLASSIFIED_00046", ["AL_MATERIAL_00001", 787, 4560, "reflector", 14]],
  ["AL_UNCLASSIFIED_00165", ["AL_MATERIAL_00001", 208, 1152, "reflector", 3]],
  ["AL_UNCLASSIFIED_00019", ["AL_MATERIAL_00001", 208, 1152, "reflector", 3]],
  ["AL_UNCLASSIFIED_00052", ["AL_MATERIAL_00001", 181, 924, "reflector", 6]],
  ["AL_UNCLASSIFIED_00053", ["AL_MATERIAL_00001", 181, 924, "reflector", 6]],
  ["AL_UNCLASSIFIED_00166", ["AL_MATERIAL_00001", 308, 1740, "reflector", 6]],
  ["AL_UNCLASSIFIED_00026", ["AL_MATERIAL_00001", 308, 1740, "reflector", 6]],
  ["AL_UNCLASSIFIED_00050", ["AL_MATERIAL_00017", 2644, 14508, "reflector"]],
  ["AL_UNCLASSIFIED_00040", ["AL_MATERIAL_00014", 282, 1488, "passive"]],
  ["AL_UNCLASSIFIED_00170", ["AL_MATERIAL_00034", 338, 1776, "passive"]],
  ["AL_UNCLASSIFIED_00042", ["AL_MATERIAL_00001", 1162, 6432, "tail", "outer"]],
  ["AL_UNCLASSIFIED_00114", ["AL_MATERIAL_00001", 327, 1776, "tail", "right"]],
  ["AL_UNCLASSIFIED_00115", ["AL_MATERIAL_00001", 327, 1776, "tail", "left"]],
  ["AL_UNCLASSIFIED_00112", ["AL_MATERIAL_00001", 173, 936, "signal"]],
  ["AL_UNCLASSIFIED_00063", ["indicator_lr", 173, 936, "signal"]],
  ["AL_UNCLASSIFIED_00116", ["AL_MATERIAL_00001", 346, 1872, "reflector", "bar"]],
]);

export function model3Part(id: string, mesh: Mesh) {
  const part = (id === realistic ? parts : id === standard ? fallback : undefined)?.get(mesh.name);
  if (part && mesh.material instanceof MeshStandardMaterial && mesh.material.name === part[0] &&
      mesh.geometry.getAttribute("position")?.count === part[1] && mesh.geometry.index?.count === part[2])
    return part;
}

// Resolve the scene which loaded, including a failed upgrade or local import.
// Only called while mounting a model or changing paint, never on a frame.
export function model3VisualId(id: string, root?: Object3D) {
  if (id !== standard || !root) return id;
  const cover = root.getObjectByName("Object_425");
  return cover instanceof Mesh && model3Part(realistic, cover)?.[3] === "clear" ? realistic : id;
}

export function model3Optic(id: string, mesh: Mesh) {
  const role = model3Part(id, mesh)?.[3];
  if (!role || !(mesh.material instanceof MeshStandardMaterial)) return;
  const insert = lampHardware(mesh, mesh.material.name, role === "passive" ? "tail" : role);
  if (role === "passive") {
    const prepare = insert.onBeforeCompile;
    insert.customProgramCacheKey = () => "model-3-reflector-v1";
    insert.onBeforeCompile = function (shader, renderer) {
      prepare.call(this, shader, renderer);
      shader.fragmentShader = withReflector(shader.fragmentShader);
    };
  }
  return insert;
}
