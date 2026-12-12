import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Float32BufferAttribute,
  Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3,
  type InterleavedBuffer, type Object3D,
} from "three";
import { brzDisplayMaterial } from "./brzDisplayMaterial.ts";

// Vehicle space, +X toward the driver. These are the front centers, not the
// centers of the barrels buried inside the faceplate.
export const BRZ_RADIO_KNOBS = {
  left: new Vector3(.09978, .7286, .3753),
  right: new Vector3(-.08594, .7290, .3755),
};
// Measured front legends, top to bottom under each knob. The lower right
// key carries two separate printed strips but has one physical switch.
export const BRZ_RADIO_KEYS = [
  { id: "previous", point: new Vector3(.10031, .70840, .37460) },
  { id: "play", point: new Vector3(.10026, .69365, .37077) },
  { id: "next", point: new Vector3(.10032, .67880, .36642) },
  { id: "mute", point: new Vector3(-.08646, .70836, .37449) },
  { id: "catalog", point: new Vector3(-.08642, .69363, .37069) },
  { id: "nav", point: new Vector3(-.08610, .67910, .36583) },
] as const;
export type RadioLights = { powered: boolean; playing: boolean; muted: boolean };
export const hazard = new Vector3(.0022, .618, .368);
export const dials = [new Vector3(.07268, .553, .3511), new Vector3(.00533, .5533, .3500), new Vector3(-.06316, .5535, .3485)];
export const switches = [.07772, .03789, -.00109, -.03969, -.07999].map(x =>
  new Vector3(x, .5126, .35055 + x * .025));

const normal = new Vector3(.022, .22, -1).normalize();
const radioNormal = new Vector3(0, .303, -1).normalize();
const hinge = new Vector3(1, 0, .025).normalize();

// Hard edges and UV seams split each connected shell into several vertex
// spans. Check the spans against the fitted part before changing anything.
// A differently exported model must retain its original static dashboard.
type Part = { center: Vector3; axis: Vector3; ranges: number[]; radius: number };
const rotary = (center: Vector3, ranges: number[], radio = false): Part =>
  ({ center, axis: radio ? radioNormal : normal, ranges, radius: radio ? .012 : .027 });
const buttons: Part[] = [
  rotary(BRZ_RADIO_KNOBS.left, [0,14, 70,20, 3357,108, 3954,42, 4174,94, 4609,372], true),
  rotary(BRZ_RADIO_KNOBS.right, [14,10, 50,20, 2783,322, 3249,108, 3996,138, 4981,48], true),
  rotary(dials[0], [6058,216, 9600,504, 12358,48]),
  rotary(dials[1], [6274,216, 8700,504, 12310,48]),
  rotary(dials[2], [6490,216, 10257,504, 13289,48]),
  ...switches.map((tip, i) => ({
    center: tip.clone().addScaledVector(normal, -.006), axis: hinge, radius: .016,
    ranges: [[5515,72, 5803,51], [5659,72, 5905,51], [5443,72, 6007,51], [5731,72, 5854,51], [5587,72, 5956,51]][i],
  })),
];

const keyRanges = [
  [4268,6, 4411,18, 4465,6, 4471,36],
  [4365,10, 4387,6, 4399,12, 4585,6],
  [4359,6, 4375,6, 4393,6, 4429,12, 4591,6],
  [4329,18, 4441,6, 4459,6, 4567,6],
  [4305,24, 4347,6, 4573,6, 4603,6],
  [90,4, 4274,6, 4284,21, 4579,6, 4597,6],
];
const radioKeys = BRZ_RADIO_KEYS.map(({ point }, i) =>
  ({ center: point, axis: radioNormal, radius: .012, ranges: keyRanges[i] }));

function bindParts(root: Object3D, mesh: Mesh, parts: Part[]) {
  const source = mesh.geometry, position = source.getAttribute("position");
  mesh.updateWorldMatrix(true, false);
  const local = new Matrix4().copy(mesh.matrixWorld).invert().multiply(root.matrixWorld);
  const point = new Vector3(), spin = new Quaternion(), delta = new Vector3();
  const joints = parts.map(part => ({
    ...part, center: part.center.clone().applyMatrix4(local), axis: part.axis.clone().transformDirection(local),
    angle: 0, press: 0,
  }));
  for (const joint of joints) {
    const { center, radius, ranges } = joint;
    for (let r = 0; r < ranges.length; r += 2) {
      for (let i = ranges[r]; i < ranges[r] + ranges[r+1]; i++)
        if (!(point.fromBufferAttribute(position, i).distanceToSquared(center) <= radius * radius)) return;
    }
  }
  const geometry = source.clone();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += .005;
  geometry.boundingBox?.expandByScalar(.005);
  const buffers = new Set<BufferAttribute | InterleavedBuffer>();
  const attributes = ["position", "normal", "tangent"].flatMap(name => {
    const input = source.getAttribute(name), output = geometry.getAttribute(name);
    if (!input || !output) return [];
    const buffer = output instanceof BufferAttribute ? output : output.data;
    buffer.setUsage(DynamicDrawUsage);
    buffers.add(buffer);
    return [{ input, output, isPoint: name === "position" }];
  });
  mesh.geometry = geometry;
  return {
    move(index: number, angle: number, press = 0) {
      const joint = joints[index];
      if (angle === joint.angle && press === joint.press) return;
      joint.angle = angle; joint.press = press;
      const { center, axis, ranges } = joint;
      spin.setFromAxisAngle(axis, angle);
      delta.copy(axis).multiplyScalar(-press).add(center);
      for (let r = 0; r < ranges.length; r += 2) {
        const start = ranges[r], count = ranges[r+1];
        for (let i = start; i < start + count; i++) for (const { input, output, isPoint } of attributes) {
          point.fromBufferAttribute(input, i);
          if (isPoint) point.sub(center);
          point.applyQuaternion(spin);
          if (isPoint) point.add(delta);
          output.setXYZ(i, point.x, point.y, point.z);
        }
        for (const buffer of buffers) {
          const stride = buffer instanceof BufferAttribute ? buffer.itemSize : buffer.stride;
          // Bound the dirty list even if the stack stays offscreen for many presses.
          if (buffer.updateRanges.length >= 24) {
            buffer.clearUpdateRanges();
            buffer.addUpdateRange(0, buffer.array.length);
          } else buffer.addUpdateRange(start * stride, count * stride);
        }
      }
      for (const buffer of buffers) buffer.needsUpdate = true;
    },
    dispose() {
      if (mesh.geometry === geometry) mesh.geometry = source;
      geometry.dispose();
    },
  };
}

export function bindStackHardware(root: Object3D) {
  const shell = root.getObjectByName("Mesh116_black1_0"), switchBody = root.getObjectByName("Mesh116__Color_B06_2_0");
  const triangle = root.getObjectByName("Mesh116_Color_A06_0");
  if (!(shell instanceof Mesh) || !(switchBody instanceof Mesh) || !(triangle instanceof Mesh) ||
    shell.geometry.attributes.position?.count !== 13568 || switchBody.geometry.attributes.position?.count !== 479 ||
    triangle.geometry.attributes.position?.count !== 3) return;
  const keys = bindParts(root, shell, [...buttons, ...radioKeys]);
  if (!keys) return;
  const body = bindParts(root, switchBody, [{ center: hazard, axis: normal, radius: .026, ranges: [0, 93] }]);
  const face = body && bindParts(root, triangle, [{ center: hazard, axis: normal, radius: .013, ranges: [0, 3] }]);
  if (!face) { keys.dispose(); body?.dispose(); return; }
  const original = triangle.material, lit = new MeshBasicMaterial({ color: 0xff453b, toneMapped: false });
  return {
    move: keys.move,
    pressRadioKey(index: number, amount: number) { keys.move(buttons.length + index, 0, amount); },
    hazard(amount: number, on: boolean) {
      body!.move(0, 0, amount); face.move(0, 0, amount);
      triangle.material = on ? lit : original;
    },
    dispose() {
      triangle.material = original; lit.dispose();
      face.dispose(); body!.dispose(); keys.dispose();
    },
  };
}

// The installed caps project to just a few pixels at the standard seat.
// Fill simple silhouettes instead of fitting words on a 14 mm dial.
function radioSymbol(ctx: CanvasRenderingContext2D, icon: typeof BRZ_RADIO_KEYS[number]["id"] | "power",
  x: number, y: number, lights: number) {
  ctx.save();
  ctx.translate(x, y);
  const lit = (lights & 1) !== 0, muted = (lights & 4) !== 0;
  ctx.fillStyle = ctx.strokeStyle = icon === "power" ? (lit ? "#7efaa8" : "#ffbf66")
    : icon === "mute" && muted ? "#ffad5c" : lit ? "#f5fbff" : "#94a3b1";
  ctx.lineWidth = 8;
  const shape = (...points: number[]) => {
    ctx.beginPath(); ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.fill();
  };
  switch (icon) {
    case "power":
      ctx.beginPath(); ctx.arc(0, 1, 15, -.26 * Math.PI, 1.26 * Math.PI); ctx.stroke();
      ctx.fillRect(-4, -20, 8, 21);
      break;
    case "play":
      if (lights & 2) { ctx.fillRect(-14, -16, 10, 32); ctx.fillRect(4, -16, 10, 32); }
      else shape(-12,-17, 17,0, -12,17);
      break;
    case "previous":
    case "next":
      if (icon === "previous") ctx.scale(-1, 1);
      shape(-18,-17, 10,0, -18,17); ctx.fillRect(11,-17,8,34);
      break;
    case "mute":
      shape(-23,-8, -13,-8, 0,-18, 0,18, -13,8, -23,8);
      ctx.beginPath();
      if (muted) {
        ctx.moveTo(7,-10); ctx.lineTo(24,10); ctx.moveTo(24,-10); ctx.lineTo(7,10);
      } else ctx.arc(1, 0, 17, -.32 * Math.PI, .32 * Math.PI);
      ctx.stroke();
      break;
    case "catalog":
      for (const row of [-14, 0, 14]) {
        ctx.fillRect(-23, row-4, 8, 8); ctx.fillRect(-9, row-4, 32, 8);
      }
      break;
    case "nav":
      shape(0,-20, 21,17, 0,9, -21,17);
      break;
  }
  ctx.restore();
}

// A single depth-tested draw for all printed faces. Never upload a new atlas
// for a camera or hand movement. Only the minute, lights and legends matter.
export function bindStackLegends(root: Object3D) {
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 352;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { material, texture: map } = brzDisplayMaterial(canvas);
  material.alphaTest = .45;
  const geometry = new BufferGeometry(), positions: number[] = [], uv: number[] = [], indices: number[] = [];
  function plate(center: Vector3, width: number, height: number, x: number, y: number, w: number, h: number, slope = .22) {
    const base = positions.length / 3;
    for (const [u,v] of [[0,1],[1,1],[1,0],[0,0]]) {
      const dx = (.5 - u) * width, dy = (.5 - v) * height;
      positions.push(center.x + dx, center.y + dy, center.z + dy * slope + dx * .022);
      uv.push((x + u*w) / canvas.width, 1 - (y + v*h) / canvas.height);
    }
    indices.push(base,base+1,base+2, base,base+2,base+3);
    return base;
  }
  plate(new Vector3(.05465,.61974,.3746), .0316,.0125, 4,210,212,74,.27);
  dials.forEach((center,i) => plate(center.clone().addScaledVector(normal,.001), .029,.028, 4+i*168,4,156,156));
  switches.forEach((center,i) => plate(center.clone().add(new Vector3(0,.0085,.0025)),.023,.008,4+i*100,166,92,36));
  const caps = Object.values(BRZ_RADIO_KNOBS).map((center, i) =>
    plate(center.clone().addScaledVector(radioNormal,.0007),.0143,.0137, 232+96*i,208,76,76,.303));
  BRZ_RADIO_KEYS.forEach(({ point }, i) => {
    caps.push(plate(point.clone().addScaledVector(radioNormal,.00045), i < 3 ? .0164 : .014, .0102,
      8 + 84*i,292,76,52,.29));
  });
  const points = new Float32BufferAttribute(positions,3);
  geometry.setAttribute("position", points); geometry.setAttribute("uv", new Float32BufferAttribute(uv,2)); geometry.setIndex(indices);
  const mesh = new Mesh(geometry, material);
  mesh.name = "brz-stack-legends"; mesh.userData.dynamic = true; mesh.visible = false; root.add(mesh);
  let previousMinute = -2, previousBits = -1, previousLights = -1, left = NaN, right = NaN;
  return {
    mesh,
    press(side: number, amount: number) {
      const start = caps[side];
      for (let i = start; i < start+4; i++)
        points.setXYZ(i, positions[i*3], positions[i*3+1] - radioNormal.y*amount, positions[i*3+2] - radioNormal.z*amount);
      points.needsUpdate = true;
    },
    update(bits: number, turns: number[], powered: boolean, brightness: number, radio?: RadioLights) {
      material.color.setScalar(brightness);
      const minute = powered ? Math.floor(Date.now()/60000) : -1;
      const lights = radio?.powered ? 1 | Number(radio.playing) << 1 | Number(radio.muted) << 2 : 0;
      if (minute === previousMinute && bits === previousBits && lights === previousLights &&
          left === turns[0] && right === turns[1]) return;
      previousLights = lights;
      previousMinute = minute; previousBits = bits; left = turns[0]; right = turns[1];
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const amber = "#ffbd59", white = "#eff6f7", black = "#080b0f";
      ctx.fillStyle = black; ctx.fillRect(4,210,212,74);
      if (powered) {
        const now = new Date(minute*60000);
        ctx.fillStyle = amber; ctx.font = "bold 77px monospace";
        ctx.fillText(`${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`,110,251,206);
      }
      function disc(x:number,y:number,r:number,color:string) {
        ctx!.fillStyle = color; ctx!.beginPath(); ctx!.arc(x,y,r,0,2*Math.PI); ctx!.fill();
      }
      ["ABS","TRAC","VSC"].forEach((label, i) => {
        const x = 82 + 168*i, enabled = !!(bits & (1 << i));
        disc(x,82,77,"#47525a"); disc(x,82,71,black);
        ctx.fillStyle = white; ctx.font = "bold 43px sans-serif"; ctx.fillText(label,x,74,132);
        ctx.fillStyle = enabled ? amber : "#9ea6ae"; ctx.font = "bold 24px sans-serif";
        ctx.fillText(i===2 && enabled ? "SPORT" : enabled ? "ON" : "OFF",x,117);
        disc(x+(enabled ? 29 : -29),33,7,enabled ? amber : "#88959b");
      });
      ["A/C","REC","FAN","FRT","REAR"].forEach((label,i) => {
        const x = 4+100*i;
        ctx.fillStyle = black; ctx.fillRect(x,166,92,36);
        ctx.font = "bold 32px sans-serif"; ctx.fillStyle = bits & (8 << i) ? amber : white;
        ctx.fillText(label,x+46,186,90);
      });
      turns.forEach((turn,i) => {
        const x = 270+96*i, y = 246, angle = turn*2*Math.PI;
        disc(x,y,37,"#44515a"); disc(x,y,33,black);
        radioSymbol(ctx, i ? "power" : "play", x, y, lights);
        disc(x+Math.sin(angle)*29,y-Math.cos(angle)*29,7,amber);
      });
      BRZ_RADIO_KEYS.forEach(({ id }, i) => {
        const x = 8 + 84*i;
        ctx.fillStyle = black; ctx.fillRect(x,292,76,52);
        radioSymbol(ctx, id, x + 38, 318, lights);
      });
      map.needsUpdate = true;
    },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); map.dispose(); },
  };
}
