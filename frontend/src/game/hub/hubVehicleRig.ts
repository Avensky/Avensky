import { Group, Mesh, Raycaster, Vector3, type Object3D } from "three";
import { prepareVehicleVisual } from "../../vehicles/tools/vehicleMaterials";
import { boundsInRoot, createVehiclePartRig, type VehiclePartHinge } from "../preview/vehiclePartRig";

/** Complete source meshes, owned by one transient world vehicle instance. */
export function createHubVehicleRig(scene: Group, model: "brz" | "camaro") {
  const visual = prepareVehicleVisual(scene, model);
  const hinges = createVehiclePartRig(visual.root, model, ["door-left", "door-right"]);
  if (model === "camaro") {
    // The Camaro exports the front glass and mirrors as siblings, just as its
    // regular world renderer's DOOR_LEFT/RIGHT groups do. Move the real meshes
    // with their panel, preserving their authored world matrices.
    for (const hinge of hinges) {
      const left = hinge.part === "door-left";
      const pattern = left ? /^(?:MIRROR_LEFT(?:_\d+|_GLASS)?|LEFT_WINDOW)$/ : /^(?:MIRROR_RIGHT(?:_\d+|_GLASS)?|RIGHT_WINDOWS)$/;
      const parts: Object3D[] = [];
      visual.root.traverse(part => { if (part instanceof Mesh && pattern.test(part.name)) parts.push(part); });
      for (const part of parts) hinge.pivot.attach(part);
      // Measured imported inner door trim/armrest. These anchors follow the
      // actual panel; no surrogate door or release-lever mesh is created.
      const armrest = visual.root.getObjectByName(left ? "DOOR_LEFT_6" : "DOOR_RIGHT_6");
      if (armrest) {
        const bounds = boundsInRoot(visual.root, [armrest]);
        const point = bounds.getCenter(new Vector3());
        point.x = left ? bounds.min.x : bounds.max.x;
        const attach = (name: string, y: number, z: number) => {
          const anchor = new Group(); anchor.name = name;
          point.y = y; point.z = z;
          anchor.position.copy(hinge.pivot.worldToLocal(visual.root.localToWorld(point.clone())));
          hinge.pivot.add(anchor); return anchor;
        };
        hinge.interiorPull = attach("hub-camaro-interior-pull", .67, .06);
        hinge.interiorHandle = attach("hub-camaro-interior-release", .78, .20);
      }
    }
  }
  const bySide = new Map<number, VehiclePartHinge>();
  const closeGrips = new Map<number, Object3D>();
  for (const hinge of hinges) {
    const center = boundsInRoot(visual.root, [hinge.pivot]).getCenter(new Vector3());
    const side = Math.sign(center.x);
    bySide.set(side, hinge);
    const windows: Mesh[] = [];
    hinge.pivot.traverse(part => { if (part instanceof Mesh && /^(?:WINDOW_(?:FRONT_)?(?:LEFT|RIGHT)|LEFT_WINDOW|RIGHT_WINDOWS)$/.test(part.name)) windows.push(part); });
    windows.sort((a, b) => {
      const area = (part: Mesh) => { const size = boundsInRoot(visual.root, [part]).getSize(new Vector3()); return size.y * size.z; };
      return area(b) - area(a);
    });
    for (const window of windows) {
      const bounds = boundsInRoot(visual.root, [window]);
      for (const along of [.15, .25, .4, .55]) {
        const point = bounds.getCenter(new Vector3());
        point.y = bounds.min.y + (bounds.max.y - bounds.min.y) * .55;
        point.z = bounds.min.z + (bounds.max.z - bounds.min.z) * along;
        point.x = side > 0 ? bounds.max.x + .3 : bounds.min.x - .3;
        const origin = visual.root.localToWorld(point.clone());
        const direction = visual.root.localToWorld(point.clone().add(new Vector3(-side, 0, 0))).sub(origin).normalize();
        const hit = new Raycaster(origin, direction, 0, 1).intersectObject(window, false)[0];
        if (!hit) continue;
        const grip = new Group(); grip.name = "hub-exterior-door-close-grip";
        grip.position.copy(hinge.pivot.worldToLocal(hit.point)); hinge.pivot.add(grip);
        closeGrips.set(side, grip); break;
      }
      if (closeGrips.has(side)) break;
    }
  }
  return { ...visual, hinges, door(side: 1 | -1) { return bySide.get(side); }, closingGrip(side: 1 | -1) { return closeGrips.get(side); },
    dispose() {
      for (const hinge of hinges) hinge.releaseLever?.dispose();
      visual.dispose();
    } };
}
export type HubVehicleRig = ReturnType<typeof createHubVehicleRig>;
const rigs = new Map<string, HubVehicleRig>();
export function readHubVehicleRig(id: string) { return rigs.get(id); }
export function registerHubVehicleRig(id: string, rig: HubVehicleRig) {
  rigs.set(id, rig);
  return () => { if (rigs.get(id) === rig) rigs.delete(id); };
}
