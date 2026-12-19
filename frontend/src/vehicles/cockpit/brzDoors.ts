import { bindBrzInspection } from "../damage/brzInspection";
import {
  Group, MathUtils, Mesh, Vector3, type Object3D,
} from "three";
import { fitBrzDoorHardware } from "../../game/preview/brzDoorHardware";
import type { VehiclePartHinge } from "../../game/preview/vehiclePartRig";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { separateVehicleParts } from "../tools/staticVehicleBatches";
import type { BrzAction } from "./brzActions";
import { prepareDoorSwitches } from "./brzDoorSwitches";

type Side = "left" | "right";
export type DoorStatus = "open" | "locked" | "unlocked" | "moving";
const up = new Vector3(0, 1, 0);
const specs = {
  left: {
    matches: /^(?:Mesh(?:138|139|140|141|142|143|148|149)_|WINDOW_(?:FRONT_)?LEFT(?:_TINT)?$|driver-left-side-|brz-door-switches$)/,
    hinge: new Vector3(.835, .52, .753), grip: new Vector3(.724, .707, .224),
  },
  right: {
    matches: /^(?:Mesh(?:150|151|152|153|154|155|156|161|162)_|WINDOW_(?:FRONT_)?RIGHT(?:_TINT)?$|driver-right-side-)/,
    hinge: new Vector3(-.832, .52, .747), grip: new Vector3(-.718, .707, .219),
  },
};
const sides = ["left", "right"] as const;

// The small triangular quarterlights are fixed. Slide the two main glass
// surfaces together, clipping the lower edge inside the door skin. Each
// window owns its moving buffer only while partly lowered.
function windowPane(mesh: Mesh, sign: number) {
  const original = mesh.geometry, visible = mesh.visible;
  const source = original.getAttribute("position");
  mesh.updateMatrix();
  const local = mesh.matrix.clone(), inverse = local.clone().invert(), v = new Vector3();
  let moving: typeof original | undefined, previous = 0;
  return (amount: number) => {
    if (amount === previous) return;
    previous = amount;
    mesh.visible = visible && amount < 1;
    if (!amount || amount === 1) {
      mesh.geometry = original;
      moving?.dispose(); moving = undefined;
      return;
    }
    moving ??= original.clone();
    const target = moving.getAttribute("position");
    for (let i = 0; i < source.count; i++) {
      v.fromBufferAttribute(source, i).applyMatrix4(local);
      v.y = Math.max(.794, v.y - .34 * amount);
      v.x = sign * Math.min(.782, Math.abs(v.x) + .146 * amount);
      v.applyMatrix4(inverse);
      target.setXYZ(i, v.x, v.y, v.z);
    }
    target.needsUpdate = true;
    moving.computeBoundingSphere();
    mesh.geometry = moving;
  };
}

// Keep the parked and driving paths batched. The first pull borrows just the
// door parts, including the two live mirror surfaces and their camera owners.
// A single lease covers both doors because the same batch can contain both.
function openAssembly(root: Object3D) {
  const order = new Map(root.children.map((o, i) => [o, i]));
  const parts = [...root.children];
  const release: (() => void)[] = [];
  for (const child of root.children) {
    if (!child.visible || !(child instanceof Mesh) || !Array.isArray(child.userData.staticVehicleParts)) continue;
    const loan = separateVehicleParts(child, name => sides.some(side => specs[side].matches.test(name)));
    if (loan) {
      parts.push(...loan.parts);
      release.push(loan.dispose);
    }
  }
  const stickers = root.getObjectByName("DOOR_STICKERS");
  if (stickers instanceof Mesh && stickers.visible && stickers.geometry.index) {
    // The 12 decal triangles for both doors share one imported mesh.
    stickers.visible = false;
    release.push(() => { stickers.visible = true; });
    for (const sign of [1, -1]) {
      const decal = stickers.clone(false);
      decal.name = sign > 0 ? "Mesh139_decal" : "Mesh162_decal";
      const { index, attributes } = stickers.geometry;
      const triangles: number[] = [];
      for (let i = 0; i < index.count; i += 3)
        if (attributes.position.getX(index.getX(i)) * sign < 0)
          triangles.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
      decal.geometry = stickers.geometry.clone().setIndex(triangles);
      parts.push(decal);
      release.push(() => decal.geometry.dispose());
    }
  }
  const pivots = sides.map(side => {
    const spec = specs[side], pivot = new Group(), rest = new Group();
    pivot.name = "brz-door-" + side;
    pivot.position.copy(spec.hinge);
    rest.position.copy(spec.hinge).negate();
    pivot.add(rest);
    for (const part of parts) if (spec.matches.test(part.name)) rest.add(part);
    const hinge: VehiclePartHinge = { part: "door-" + side as VehiclePartHinge["part"],
      pivot, axis: "y", closed: 0, open: 0, angle: 0 };
    if (rest.getObjectByName(side === "left" ? "Mesh140_body_0" : "Mesh155_body_0")?.visible !== false)
      fitBrzDoorHardware(pivot, hinge);
    root.add(pivot);
    release.push(() => {
      hinge.releaseLever?.dispose();
      for (const part of [...rest.children]) if (order.has(part)) root.add(part);
      pivot.removeFromParent();
    });
    return hinge;
  });
  return {
    pivots,
    dispose() {
      for (const restore of release.reverse()) restore();
      root.children.sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity));
    },
  };
}

const approach = (current: number, target: number, step: number) =>
  current + MathUtils.clamp(target - current, -step, step);

// The car and the seated actor mount independently. The driver can only
// lean out after the glass finishes lowering. Closing waits for the arm.
const windows = new Map<string, { readonly available: boolean; occupied: boolean }>();
export function driverWindow(player: string) { return windows.get(player); }

/** First-person, local cabin hardware. Door inspection never changes seat
 * ownership, sends an exit command or alters the physical chassis collider. */
export function prepareBrzDoors(root: Object3D, player?: string) {
  const checks = ["WINDOW_LEFT", "WINDOW_RIGHT", "WINDOW_LEFT_TINT", "WINDOW_RIGHT_TINT"];
  if (!checks.every(name => root.getObjectByName(name) instanceof Mesh)) return;
  const doors = sides.map((side, index) => {
    const sign = index === 0 ? 1 : -1;
    const panes = ["", "_TINT"].map(suffix =>
      windowPane(root.getObjectByName("WINDOW_" + side.toUpperCase() + suffix) as Mesh, sign));
    const skin = root.getObjectByName(index === 0 ? "Mesh140_body_0" : "Mesh155_body_0");
    const usable = () => !skin || (skin.visible && skin.matrixAutoUpdate);
    return { side, sign, panes, usable, open: false, down: false, swing: 0, glass: 0, pull: 0, angle: 0 };
  });
  const panel = prepareDoorSwitches(root);
  let rig: ReturnType<typeof openAssembly> | undefined;
  let active = false, parked = false, locked = false, disposed = false;
  const driver = doors[0];
  const sill = {
    occupied: false,
    get available() {
      return active && driver.usable() && driver.down && driver.glass === 1 && !driver.open && !driver.swing;
    },
  };
  if (player) windows.set(player, sill);
  let notice: DoorStatus | undefined, noticeTime = 0;
  const alert = (value: DoorStatus) => { notice = value; noticeTime = 1.6; };
  const actions: BrzAction[] = doors.map(door => ({
    id: "door-" + door.side, point: specs[door.side].grip.clone(), radius: .055,
    label: door.sign > 0 ? "Driver door handle" : "Passenger door handle",
    enabled: () => active && door.usable(), pressed: () => door.open,
    activate() {
      if (!active || !door.usable()) return;
      if (!door.open && locked) return alert("locked");
      if (!door.open && !parked) return alert("moving");
      door.pull = .25;
      door.open = !door.open;
      noticeTime = 0;
    },
  }));
  for (const [i, label] of ["Driver window", "Passenger window", "Lock doors", "Unlock doors"].entries()) {
    const enabled = () => active && driver.usable() && (i >= 2 || doors[i].usable());
    const pressed = () => i < 2 ? doors[i].down : i === 2 ? locked : !locked;
    actions.push({
      id: ["window-left", "window-right", "lock-doors", "unlock-doors"][i],
      label, radius: .027, point: panel.points[i].clone(), pressed, enabled,
      activate() {
        if (!enabled()) return;
        panel.press(i);
        if (i < 2) doors[i].down = !doors[i].down;
        else {
          locked = i === 2;
          if (locked) for (const door of doors) door.open = false;
          alert(locked ? "locked" : "unlocked");
        }
      },
    });
  }
  const transformPoint = (point: Vector3, rest: Vector3, side: Side, angle: number) => {
    const hinge = specs[side].hinge;
    point.copy(rest).sub(hinge).applyAxisAngle(up, angle).add(hinge);
  };
  function update(data: Pick<VehicleTelemetry, "signal" | "speedKph">, delta: number, driver: boolean, reduced: boolean) {
    if (disposed) return;
    const dt = Number.isFinite(delta) ? MathUtils.clamp(delta, 0, .1) : 0;
    const live = driver && data.signal === "live";
    if (!live && !active) return;
    active = live;
    parked = active && data.speedKph !== null && Math.abs(data.speedKph) < .5;
    noticeTime = active ? noticeTime - dt : 0;
    for (let index = 0; index < doors.length; index++) {
      const door = doors[index];
      if (!parked) door.open = false;
      if (!active) door.down = false;
      const step = reduced || !active ? 1 : dt;
      const held = active && !reduced && !index && sill.occupied;
      const glass = approach(door.glass, Number(door.down || held), step / .72);
      if (glass !== door.glass) {
        door.glass = glass;
        for (const pane of door.panes) pane(glass);
      }
      if (!door.open && !door.pull && !door.swing) continue;
      rig ??= openAssembly(root);
      const hinge = rig.pivots[index];
      door.pull = Math.max(0, door.pull - step);
      hinge.releaseLever?.place(Math.sin(door.pull * Math.PI / .25));
      door.swing = approach(door.swing, Number(door.open), step / (door.open ? .48 : parked ? .34 : .18));
      door.angle = -door.sign * .87 * MathUtils.smoothstep(door.swing, 0, 1);
      hinge.pivot.rotation.y = door.angle;
      transformPoint(actions[index].point, specs[door.side].grip, door.side, door.angle);
      if (!index) panel.points.forEach((p, i) => transformPoint(actions[i + 2].point, p, door.side, door.angle));
    }
    if (rig && doors.every(d => !d.swing && !d.pull)) { rig.dispose(); rig = undefined; }
    panel.update(dt, reduced || !active, locked, doors[0].down, doors[1].down);
  }
  const unbind = bindBrzInspection(root, () => {
    update({ signal: "offline", speedKph: null }, 0, false, true);
  });
  return {
    actions, update,
    get status(): DoorStatus | undefined {
      if (noticeTime > 0) return notice;
      return doors.some(d => d.swing > 0 || d.open) ? "open" : undefined;
    },
    dispose() {
      if (disposed) return;
      update({ signal: "offline", speedKph: null }, 0, false, true);
      unbind();
      if (player && windows.get(player) === sill) windows.delete(player);
      disposed = true;
      rig?.dispose();
      panel.dispose();
    },
  };
}
