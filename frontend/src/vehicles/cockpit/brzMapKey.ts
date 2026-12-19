import { CircleGeometry, Mesh, Vector3, type Object3D } from "three";
import { brzDisplayMaterial } from "./brzDisplayMaterial";
import { toggleBrzMap } from "./brzFocus";
import type { BrzAction } from "./brzActions";

// The last blank on the clock rail, outboard of the ignition barrel.
// Car coordinates run from right to left across the dash.
const center = new Vector3(-.104, .619, .361);
export function prepareBrzMapKey(root: Object3D) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const ring = ctx.createLinearGradient(0, 0, 0, 256);
  ring.addColorStop(0, "#e3e5e7"); ring.addColorStop(.46, "#4e5862");
  ring.addColorStop(.67, "#20252a"); ring.addColorStop(1, "#888f95");
  const front = ctx.createLinearGradient(0, 0, 0, 256);
  front.addColorStop(0, "#34414a"); front.addColorStop(.6, "#141b20"); front.addColorStop(1, "#0b0d0f");
  ctx.fillStyle = ring;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = front;
  ctx.beginPath(); ctx.arc(128,128,115,0,Math.PI * 2); ctx.fill();
  ctx.lineWidth = 7; ctx.strokeStyle = "#090c0e"; ctx.stroke();
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = 16;
  ctx.strokeStyle = "#c7efff";
  ctx.beginPath();
  ctx.moveTo(117,90); ctx.lineTo(77,130); ctx.lineTo(77,87);
  ctx.moveTo(77,130); ctx.lineTo(120,130);
  ctx.moveTo(140,105); ctx.lineTo(180,65); ctx.lineTo(180,108);
  ctx.moveTo(180,65); ctx.lineTo(137,65);
  ctx.stroke();
  ctx.fillStyle = "#f5f8fb"; ctx.textAlign = "center"; ctx.font = "bold 62px Arial";
  ctx.fillText("MAP", 128, 193, 150);
  const { material, texture } = brzDisplayMaterial(canvas);
  const mesh = new Mesh(new CircleGeometry(.014, 48), material);
  mesh.rotation.set(Math.atan2(.22, 1), Math.PI - .022, 0);
  mesh.position.copy(center);
  mesh.name = "brz-map-key"; mesh.visible = false; mesh.userData.dynamic = true; root.add(mesh);
  const action: BrzAction = {
    id: "brz-map-zoom", label: "Zoom in on dashboard map", description: "Expand navigation · =",
    point: center, radius: .015, minimum: 44, enabled: () => mesh.visible, activate: toggleBrzMap,
  };
  return {
    action,
    update(active: boolean) { mesh.visible = active; },
    dispose() {
      mesh.removeFromParent(); mesh.geometry.dispose(); texture.dispose(); material.dispose();
      canvas.width = canvas.height = 1;
    },
  };
}
