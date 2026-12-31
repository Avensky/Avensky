import {
  CircleGeometry, Color, Float32BufferAttribute, Group, LatheGeometry, Matrix4,
  Mesh, MeshBasicMaterial, Vector2, Vector3, type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { IGNITION_ANGLES, IGNITION_POSITIONS } from "../../ui/Cockpit/ignition/geometry.ts";
import { engineDisplayState } from "../../ui/engineDisplayState.ts";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { brzDisplayMaterial } from "./brzDisplayMaterial.ts";
import { BRZ_IGNITION_FACE, BRZ_IGNITION_NORMAL, readIgnitionGesture } from "./brzIgnition.ts";

// Dimensions in mm until the final scale. A recessed return, satin lip,
// chamfer and dark gasket occupy one indexed mesh. Bake the reflection
// into the vertices to keep the trim legible at night without a new light.
function bezelGeometry() {
  const profile = [
    [22, -14, 0x0b0d11], [22, -1, 0x181b20], [21.4, .3, 0x424850],
    [20.9, 1, 0xa0a7b0], [20.3, 1.2, 0xf0f2f3], [19.5, 1.2, 0x858a90],
    [19.2, .8, 0x363c43], [19, .3, 0x13161a], [18.7, -3, 0x08090b],
  ];
  const geometry = new LatheGeometry(profile.map(([r,z]) => new Vector2(r,z)), 64);
  geometry.rotateX(Math.PI / 2);
  const colors = [], points = geometry.getAttribute("position"), color = new Color();
  for (let i = 0; i < points.count; i++) {
    const angle = Math.atan2(points.getY(i), points.getX(i));
    color.setHex(profile[i % profile.length][2]);
    color.multiplyScalar(.28 + .45 * Math.cos(angle + .6) ** 4 + .25 * (1 + Math.sin(angle)));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry.scale(.001, .001, .001);
}

// Shaft, chrome shoulder, moulded grip, inset stripe and amber index.
// Rotation changes only the object transform, never the vertex buffers.
function keyGeometry() {
  const parts = [
    [7, 2.4, 13, 0, 5.5, .4, 0xabb4bd],
    [17, 6.2, 3, 0, 11, .8, 0x929ba4],
    [22, 10, 10, 0, 15, 2, 0x333941],
    [20, 8.2, 2, 0, 19.25, .8, 0xadb3b8],
    [18.8, 7, 2, 0, 19.6, .7, 0x1c2229],
    [4.8, 1.45, 1, 6, 20.35, .35, 0xffb158],
  ].map(([w,h,d,x,z,r,tint]) => {
    const geometry = new RoundedBoxGeometry(w,h,d,1,r);
    geometry.translate(x,0,z);
    const colors = [], normals = geometry.getAttribute("normal"), color = new Color();
    for (let i = 0; i < normals.count; i++) {
      color.setHex(tint).multiplyScalar(.58 + .4 * normals.getZ(i) + .32 * normals.getY(i));
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    return geometry;
  });
  const grip = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return grip.scale(.001, .001, .001);
}

function drawFace(ctx: CanvasRenderingContext2D, push: boolean, phase: number, light: string) {
  ctx.save();
  ctx.translate(192, 192);
  const circle = (radius: number, fill: string) => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  circle(274, "#101316");
  circle(188, light);
  circle(180, "#13181d");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (push) {
    ctx.font = "bold 40px sans-serif";
    ctx.fillStyle = "#e2e6eb";
    ctx.fillText("ENGINE", 0, -47);
    ctx.fillText("START", 0, 0);
    ctx.fillText("STOP", 0, 47);
    ctx.fillStyle = light;
    ctx.fillRect(-37, -119, 74, 12);
  } else {
    circle(106, "#747c84");
    circle(101, "#282e37");
    circle(86, "#555c65");
    circle(81, "#16191c");
    ctx.fillStyle = "#050608";
    ctx.fillRect(-13, -57, 26, 114);
    ctx.font = "bold 29px sans-serif";
    IGNITION_POSITIONS.forEach((label, index) => {
      ctx.save();
      ctx.rotate((IGNITION_ANGLES[index] + 90) * Math.PI / 180);
      ctx.fillStyle = phase === index ? light : "#e3e6ec";
      ctx.fillText(label, 0, -149);
      ctx.fillRect(-5, -125, 10, 15);
      ctx.restore();
    });
    ctx.fillStyle = "#edf0f4";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText("ENGINE", 0, 139);
  }
  ctx.restore();
}

type Power = Pick<VehicleTelemetry, "signal" | "engineOn" | "resourceMask" | "cabinMask">;

/** Mounted only by the local fitted dashboard. The grip follows the hand
 * immediately. Only a live engine acknowledgement can light the green ring. */
export function prepareBrzIgnition(root: Object3D, push = false) {
  const mount = new Group();
  mount.name = "BRZ ignition";
  mount.position.copy(BRZ_IGNITION_FACE);
  const normal = BRZ_IGNITION_NORMAL;
  const right = new Vector3(0,1,0).cross(normal).normalize();
  mount.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, normal.clone().cross(right), normal));
  mount.visible = false;
  const trim = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const bezel = new Mesh(bezelGeometry(), trim);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext("2d");
  const { material, texture } = brzDisplayMaterial(canvas);
  const face = new Mesh(new CircleGeometry(.0192, 64), material);
  const key = push ? undefined : new Mesh(keyGeometry(), trim);
  mount.add(bezel, face);
  if (key) mount.add(key);
  root.add(mount);

  let painted = -1, lastLight = "";
  return {
    center: BRZ_IGNITION_FACE,
    update(data: Power, delta: number, active: boolean, reduced: boolean) {
      const snap = reduced || !mount.visible;
      mount.visible = active;
      if (!active) return;
      const gesture = readIgnitionGesture();
      const mask = data.cabinMask ?? 0;
      const phase = gesture.held ? gesture.phase : (mask >>> 10) & 3;
      const motor = engineDisplayState(data);
      const light = motor === "running" ? "#91eab6" : motor === "cranking" ? "#fff2cd"
        : motor === "unavailable" ? "#696f76" : "#ffb15d";
      if (ctx && (phase !== painted || light !== lastLight)) {
        drawFace(ctx, push, phase, light);
        painted = phase;
        lastLight = light;
        texture.needsUpdate = true;
      }
      const alpha = snap ? 1 : 1 - Math.exp(-Math.max(0, delta) * 26);
      if (key) {
        const angle = -IGNITION_ANGLES[phase] * Math.PI / 180;
        key.visible = gesture.held || !!(mask & 4096);
        key.rotation.z += (angle - key.rotation.z) * alpha;
      } else {
        const travel = gesture.held && phase === 3 ? -.0017 : .0004;
        face.position.z += (travel - face.position.z) * alpha;
      }
    },
    dispose() {
      mount.removeFromParent();
      bezel.geometry.dispose();
      key?.geometry.dispose();
      face.geometry.dispose();
      trim.dispose();
      material.dispose();
      texture.dispose();
      canvas.width = canvas.height = 1;
    },
  };
}
