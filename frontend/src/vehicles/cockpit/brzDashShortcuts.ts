import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3, type Object3D } from "three";
import { unpackCockpit } from "../../store/input/protocol/cockpitMasks";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import type { BrzAction } from "./brzActions";
import { brzDisplayMaterial } from "./brzDisplayMaterial";

// Measured inside the raised rim of the passenger trim, between the head unit
// and round vent. Keep switches fixed here even when either door swings out.
const trim = "Mesh119__Color_B06_2_0";
const tl = new Vector3(-.177, .7606, .3815), tr = new Vector3(-.4941, .7500, .3942);
const bl = new Vector3(-.1724, .6748, .3538), br = new Vector3(-.4980, .6785, .3624);
function face(u: number, v: number) {
  // Clear the 8.8 mm centre bulge through the full 3 mm press. The
  // small lateral offset keeps the vent-side edge inside the trim.
  u = .015 + u * .97;
  v = .02 + v * .96;
  const p = tl.clone().lerp(tr, u).lerp(bl.clone().lerp(br, u), v);
  p.x += .007; p.y += .005; p.z -= .015;
  return p;
}

const icons = [
  "M22 39 Q64 17 106 39 L94 83 Q64 71 34 83 Z M62 77 L83 47 M54 82 L69 62",
  "M26 80 V29 H66 Q85 29 103 61 V80 Z M64 44 V68 M53 58 L64 69 L75 58",
  "M39 52 H89 V88 H39 Z M64 66 V75",
  "M43 84 V42 Q43 23 56 23 H72 Q85 23 85 42 V84 Q85 91 78 91 H50 Q43 91 43 84 Z M45 47 Q64 40 83 47 M45 73 H83 M42 45 L21 66 M86 45 L107 66",
];

// One immutable atlas. The paired indicators under window and door represent
// driver and passenger independently, including changes from the armrest.
function paint(ctx: CanvasRenderingContext2D) {
  const finish = ctx.createLinearGradient(0, 8, 0, 120);
  finish.addColorStop(0, "#38434c"); finish.addColorStop(.4, "#222a30"); finish.addColorStop(1, "#10151b");
  const paths = icons.map(d => new Path2D(d));
  for (let key = 0; key < 4; key++) for (let state = 0; state < 4; state++) {
    ctx.save();
    ctx.translate(128 * key, 128 * state);
    ctx.fillStyle = "#080b0e"; ctx.fillRect(0, 0, 128, 128);
    ctx.beginPath(); ctx.roundRect(5, 6, 118, 114, 12);
    ctx.fillStyle = finish; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#687580"; ctx.stroke();
    const accent = key === 2 || key === 3 ? "#ffc16c" : "#8feaff";
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.lineWidth = 7; ctx.strokeStyle = state ? accent : "#f4f8ff";
    ctx.stroke(paths[key]);
    if (key === 2) ctx.stroke(new Path2D(state
      ? "M48 51 V40 A16 16 0 0 1 80 40 V51"
      : "M48 51 V40 A16 16 0 0 1 80 40"));
    const paired = key === 1 || key === 3;
    for (let side = 0; side < (paired ? 2 : 1); side++) {
      ctx.fillStyle = state & (1 << side) ? accent : "#515c63";
      ctx.fillRect(paired ? 32 + side * 37 : 46, 101, paired ? 27 : 36, 7);
    }
    ctx.restore();
  }
}

export function prepareBrzDashShortcuts(root: Object3D, sources: readonly BrzAction[], wipers: () => void) {
  if (!root.children.some(node => node.name === trim ||
    node.userData.staticVehicleParts?.some((part: { name: string }) => part.name === trim))) return;
  const find = (id: string) => sources.find(a => a.id === id);
  const win = find("window-left"), otherWin = find("window-right");
  const door = find("door-left"), otherDoor = find("door-right");
  const lock = find("lock-doors"), unlock = find("unlock-doors");
  if (!win || !otherWin || !door || !otherDoor || !lock || !unlock) return;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  paint(ctx);
  const { material, texture } = brzDisplayMaterial(canvas);
  const geometry = new BufferGeometry();
  const pos = new Float32BufferAttribute(new Float32Array(32 * 3), 3);
  const uv = new Float32BufferAttribute(new Float32Array(32 * 2), 2);
  const indices: number[] = [], rest: number[] = [];
  for (let i = 0; i < 4; i++) {
    const k = 8 * i;
    for (let j = 0; j < 8; j++) {
      const p = face((i + (j & 1)) / 4, (j & 2) / 2);
      rest.push(p.z);
      pos.setXYZ(k + j, p.x, p.y, p.z + (j >= 4 ? .022 : 0));
      uv.setXY(k + j, (i + (j & 1 ? .995 : .005)) / 4, 1 - (j & 2 ? .995 : .005) / 4);
    }
    indices.push(k, k+2, k+1, k+1, k+2, k+3);
    for (const [a, b] of [[0,1],[1,3],[3,2],[2,0]])
      indices.push(k+a, k+b, k+a+4, k+b, k+b+4, k+a+4);
  }
  geometry.setAttribute("position", pos); geometry.setAttribute("uv", uv); geometry.setIndex(indices);
  const mesh = new Mesh(geometry, material);
  mesh.name = "brz-dash-shortcuts"; mesh.userData.dynamic = true;
  mesh.visible = false; root.add(mesh);
  const perimeter = [face(0,0), face(1,0), face(1,1), face(0,1)];
  let disposed = false, now = 0, supported = false;
  const until = [0,0,0,0], last = [-1,-1,-1,-1];
  const enabled = () => !disposed && mesh.visible && win.enabled?.() !== false;
  function key(i: number, name: string, label: string, run: () => void, pressed?: () => boolean, held?: () => void): BrzAction {
    const ready = () => enabled() && (i !== 0 || supported);
    const press = (action: () => void) => () => {
      if (!ready()) return;
      until[i] = now + .16;
      action();
    };
    return { id: "dash-" + name, label, point: face((i + .5) / 4, .5), radius: .04, minimum: 44,
      enabled: ready, pressed, activate: press(run), activateHeld: held && press(held) };
  }
  const actions = [
    key(0, "wipers", "Open windshield wiper and washer controls", wipers),
    key(1, "window", "Driver window, hold for passenger window", win.activate, win.pressed, otherWin.activate),
    key(2, "lock", "Lock or unlock doors", () => (lock.pressed?.() ? unlock : lock).activate(), lock.pressed),
    key(3, "door", "Driver door, hold for passenger door", door.activate, door.pressed, otherDoor.activate),
  ];
  function set(i: number, state: number, reduced: boolean) {
    const down = !reduced && now < until[i];
    const code = state * 2 + Number(down);
    if (last[i] === code) return;
    last[i] = code;
    for (let j = 0; j < 4; j++) {
      const index = i * 8 + j;
      pos.setZ(index, rest[index] + (down ? .003 : 0));
      uv.setY(index, 1 - (state + (j & 2 ? .995 : .005)) / 4);
    }
    pos.needsUpdate = uv.needsUpdate = true;
  }
  return {
    actions, perimeter,
    update(data: VehicleTelemetry, time: number, active: boolean, reduced: boolean) {
      if (disposed) return;
      mesh.visible = active && data.signal === "live";
      if (!mesh.visible) return;
      now = time;
      supported = data.config.cockpitVersion >= 2;
      const wiping = supported && !!unpackCockpit(data.cockpitMask ?? undefined).wipers;
      set(0, Number(wiping), reduced);
      set(1, Number(win.pressed?.()) + 2 * Number(otherWin.pressed?.()), reduced);
      set(2, Number(lock.pressed?.()), reduced);
      set(3, Number(door.pressed?.()) + 2 * Number(otherDoor.pressed?.()), reduced);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mesh.removeFromParent(); geometry.dispose(); material.dispose(); texture.dispose();
      canvas.width = canvas.height = 1;
    },
  };
}
