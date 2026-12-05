import {
  BoxGeometry, CanvasTexture, Color, Matrix4, Mesh, MeshBasicMaterial,
  SRGBColorSpace, Vector3, type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The measured armrest has a flat fore-aft section behind the fixed pull.
// Keep the four moving keycaps and the dark bezel in a single draw.
const width = .074, height = .054;
const keyCenters = [[-width / 2, height / 2], [width / 2, height / 2],
  [-width / 2, -height / 2], [width / 2, -height / 2]];

function switchArt() {
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#12161a";
  ctx.fillRect(0, 0, 512, 192);
  ctx.lineJoin = ctx.lineCap = "round";
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(i * 128 + 64, 48);
    ctx.fillStyle = "#30353b";
    ctx.beginPath(); ctx.roundRect(-61, -45, 122, 90, 12); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#69727a"; ctx.stroke();
    ctx.lineWidth = 5; ctx.strokeStyle = ctx.fillStyle = "#f7f7f5";
    if (i < 2) {
      ctx.beginPath();
      ctx.moveTo(-35, 16); ctx.lineTo(-35, -18); ctx.lineTo(15, -18);
      ctx.lineTo(35, -6); ctx.lineTo(35, 16); ctx.closePath(); ctx.stroke();
      ctx.font = "bold 26px system-ui"; ctx.textAlign = "center";
      ctx.fillText(i ? "R" : "L", -2, 9);
    } else {
      ctx.strokeRect(-18, -4, 36, 26);
      ctx.beginPath();
      ctx.moveTo(-12, -4); ctx.lineTo(-12, -13);
      ctx.arc(0, -13, 12, Math.PI, Math.PI * 2);
      if (i === 2) ctx.lineTo(12, -4);
      ctx.stroke();
      ctx.fillRect(-2, 5, 4, 9);
    }
    ctx.restore();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function prepareDoorSwitches(root: Object3D) {
  const caps = keyCenters.map(([x, y]) => new BoxGeometry(width - .002, height - .002, .012).translate(x, y, .006));
  const perKey = caps[0].attributes.position.count;
  const base = new BoxGeometry(width * 2 + .008, height * 2 + .008, .044).translate(0, 0, -.021);
  const pieces = [...caps, base];
  for (const [i, part] of pieces.entries()) {
    const uv = part.getAttribute("uv");
    // BoxGeometry's front face owns vertices 16–19. Recesses use the blank
    // lower half of the atlas so the icons never wrap down a key's sides.
    for (let j = 0; j < uv.count; j++) {
      if (i < 4 && j >= 16 && j < 20) uv.setXY(j, (i + uv.getX(j)) / 4, .5 + uv.getY(j) * .5);
      else uv.setXY(j, .5, .25);
    }
    const color = part.attributes.position.clone();
    for (let j = 0; j < color.count; j++) color.setXYZ(j, 1, 1, 1);
    part.setAttribute("color", color);
  }
  const geometry = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  const map = switchArt();
  const material = new MeshBasicMaterial({ map: map ?? null, vertexColors: true, toneMapped: false });
  const mesh = new Mesh(geometry, material);
  mesh.name = "brz-door-switches";
  const outward = new Vector3(-1, .20, 0).normalize(), right = new Vector3(0, 0, 1);
  mesh.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, new Vector3().crossVectors(outward, right), outward));
  mesh.position.set(.738, .57, .036);
  mesh.updateMatrix();
  root.add(mesh);
  const points = keyCenters.map(([x, y]) => new Vector3(x, y, .012).applyMatrix4(mesh.matrix));
  const position = geometry.getAttribute("position"), colors = geometry.getAttribute("color");
  const normal = new Color(0xffffff), selected = new Color(0x90e8ff);
  const remaining = [0, 0, 0, 0], depth = [0, 0, 0, 0];
  let lit = -1;
  return {
    points,
    press(i: number) { remaining[i] = .18; },
    update(dt: number, reduced: boolean, locked: boolean, left: boolean, right: boolean) {
      const next = (left ? 1 : 0) | (right ? 2 : 0) | (locked ? 4 : 8);
      for (let i = 0; i < 4; i++) {
        if (lit !== next) {
          const color = (next & (1 << i)) ? selected : normal;
          for (let j = i * perKey; j < (i + 1) * perKey; j++) colors.setXYZ(j, color.r, color.g, color.b);
          colors.needsUpdate = true;
        }
        if (remaining[i] || depth[i]) {
          remaining[i] = reduced ? 0 : Math.max(0, remaining[i] - dt);
          const offset = -.005 * Math.sin(remaining[i] * Math.PI / .18);
          for (let j = i * perKey; j < (i + 1) * perKey; j++)
            position.setZ(j, position.getZ(j) - depth[i] + offset);
          depth[i] = offset;
          position.needsUpdate = true;
        }
      }
      lit = next;
    },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); map?.dispose(); },
  };
}
