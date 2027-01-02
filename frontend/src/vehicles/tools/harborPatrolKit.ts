import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh,
  MeshStandardMaterial, Quaternion, SRGBColorSpace, TorusGeometry, Vector3,
  type BufferGeometry, type Matrix4, type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fitPatrolLightbar } from "./patrolKit.ts";

const navy = "#102942", ivory = "#f3f6ee", teal = "#11959e", gold = "#efbb65";
const steel = "#acbec5", rubber = "#1c2731", orange = "#ff581c";
const equipmentName = "Harbor Patrol equipment";

function collarPrint() {
  const canvas = globalThis.document?.createElement("canvas");
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;
  canvas.width = 2048;
  canvas.height = 256;
  ctx.fillStyle = navy;
  ctx.fillRect(0, 0, 2048, 256);
  ctx.fillStyle = teal;
  ctx.fillRect(46, 199, 1956, 18);
  ctx.fillStyle = gold;
  ctx.fillRect(46, 185, 1956, 7);
  ctx.save();
  ctx.translate(142, 103);
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI / 7, r = i % 2 ? 47 : 78;
    ctx.lineTo(r * Math.sin(a), -r * Math.cos(a));
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = navy;
  ctx.beginPath();
  ctx.arc(0, 0, 39, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = ivory;
  ctx.font = "italic 900 39px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("AV", 0, 14);
  ctx.restore();
  ctx.fillStyle = ivory;
  ctx.font = "italic 900 154px Arial, sans-serif";
  ctx.fillText("HARBOR PATROL", 255, 157, 1375);
  ctx.fillStyle = teal;
  ctx.fillRect(1660, 52, 8, 105);
  ctx.fillStyle = gold;
  ctx.font = "900 98px Arial, sans-serif";
  ctx.fillText("HP 08", 1704, 142, 294);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Project onto the exterior of each inflatable tube, following its rise toward +Z.
// The inside, underside and ends sample a blank corner of the same print.
function printedCollar(source: BufferGeometry, local: Matrix4) {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  const { position, uv } = geometry.attributes;
  const tri = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < position.count; i += 3) {
    tri.forEach((p, j) => p.fromBufferAttribute(position, i + j).applyMatrix4(local));
    const outside = tri.every(p => Math.abs(p.x) > 1.15);
    for (const [j, { x, y, z }] of tri.entries()) {
      const center = .731 + .04 * Math.max(0, z + 1.55) + .05 * Math.max(0, z - .45);
      if (outside) uv.setXY(i + j, .5 - Math.sign(x) * (z + .87) / 5.1, .5 + (y - center) / .55);
      else uv.setXY(i + j, 0, 0);
    }
  }
  return geometry;
}

type Point = [number, number, number];

// The tender has a bare deck. Keep all fixed fittings in one vertex-colored draw.
function marineEquipment() {
  const pieces: BufferGeometry[] = [];
  const add = (shape: BufferGeometry, color: string) => {
    const geometry = shape.index ? shape.toNonIndexed() : shape;
    if (geometry !== shape) shape.dispose();
    const tint = new Color(color);
    const colors = new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    geometry.setAttribute("color", colors);
    pieces.push(geometry);
  };
  const box = (color: string, at: Point, size: Point, radius = 0, tilt = 0) => {
    const shape = radius ? new RoundedBoxGeometry(...size, 1, radius) : new BoxGeometry(...size);
    add(shape.rotateX(tilt).translate(...at), color);
  };
  const tube = (color: string, from: Point, to: Point, r: number) => {
    const direction = new Vector3(...to).sub(new Vector3(...from));
    const center = new Vector3(...from).addScaledVector(direction, .5);
    const shape = new CylinderGeometry(r, r, direction.length(), 10);
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    add(shape.applyQuaternion(turn).translate(center.x, center.y, center.z), color);
  };

  // Hand lines follow the measured crown of each tube around the bow.
  const anchors: Point[] = [
    [1.175, 1.065, -3.18], [1.175, 1.065, -2.12], [1.175, 1.087, -1],
    [1.17, 1.13, 0], [1.145, 1.209, 1], [1.025, 1.299, 1.9],
    [.835, 1.396, 2.65], [.67, 1.477, 3.14],
  ];
  for (const side of [-1, 1]) {
    let last: Point | undefined;
    for (const [x, y, z] of anchors) {
      const eye: Point = [side * x, y + .067, z];
      tube(rubber, [side*x, y - .025, z], [side*x, y + .028, z], .074);
      tube(steel, [side*x, y + .027, z], eye, .025);
      if (last) {
        const mid: Point = [(last[0]+eye[0])/2, (last[1]+eye[1])/2 - .029, (last[2]+eye[2])/2];
        tube(gold, last, mid, .012);
        tube(gold, mid, eye, .012);
      }
      last = eye;
    }
    tube(steel, [side*.065, 1.574, 3.65], [side*.065, 1.695, 3.65], .027);
  }
  tube(steel, [-.169, 1.695, 3.65], [.169, 1.695, 3.65], .025);

  // Four feet on the flat stern deck (y=.53559). Keep the center clear for the outboard.
  for (const side of [-1, 1]) {
    const x = side * .754;
    for (const z of [-3.18, -2.59]) {
      box(rubber, [x, .551, z], [.14, .032, .17]);
      tube(steel, [x, .56, z], [x, 2.35, -2.85], .032);
    }
    tube(steel, [x, 2, -2.85], [side * .47, 2.35, -2.85], .025);
    tube(rubber, [x, 2.42, -2.85], [x, 2.46, -2.85], .053);
    tube(side > 0 ? "#dd2435" : "#15cb90", [x, 2.46, -2.85], [x, 2.52, -2.85], .044);
  }
  box(steel, [0, 2.385, -2.85], [1.64, .07, .185], .018);
  tube(steel, [.64, 2.42, -2.85], [.64, 2.96, -2.85], .014);
  tube(rubber, [.64, 2.42, -2.85], [.64, 2.52, -2.85], .033);
  tube(ivory, [.64, 2.96, -2.85], [.64, 3.045, -2.85], .037);
  tube(steel, [-.754, 1.96, -2.88], [.754, 1.96, -2.88], .023);
  box(rubber, [-.378, 1.96, -2.94], [.09, .12, .14], .01);
  add(new TorusGeometry(.259, .058, 10, 40).translate(-.378, 1.69, -3.01), orange);
  for (let i = 0; i < 4; i++) {
    add(new TorusGeometry(.259, .06, 10, 4, .34)
      .rotateZ(i * Math.PI / 2 - .17).translate(-.378, 1.69, -3.01), ivory);
  }

  // Leaning post and console face the driver's eye at (.45, 1.75, -2.2).
  for (const x of [-.32, .51]) {
    box(rubber, [x, .551, -2.3], [.13, .032, .31]);
    tube(steel, [x, .56, -2.3], [x, 1, -2.3], .043);
    tube(steel, [x, .98, -2.414], [x, 1.22, -2.47], .024);
  }
  box(navy, [.095, 1.025, -2.28], [1.11, .146, .365], .056);
  box(navy, [.095, 1.215, -2.47], [1.11, .23, .134], .063);
  box(teal, [.095, 1.187, -2.537], [.976, .029, .006]);
  box(ivory, [.09, .917, -1.25], [1.04, .76, .604], .041);
  box(navy, [.09, 1.313, -1.25], [1.075, .105, .644], .039);
  box(teal, [.09, 1.181, -.946], [.96, .053, .011]);
  for (const x of [-.415, .595]) {
    tube(steel, [x, 1.35, -1.04], [x, 1.584, -1.104], .017);
  }
  tube(steel, [-.43, 1.584, -1.104], [.61, 1.584, -1.104], .017);
  box("#428395", [.09, 1.468, -1.072], [.98, .24, .014], 0, -.268);
  box(rubber, [-.17, 1.411, -1.41], [.338, .2, .07], .018, .37);
  box("#153949", [-.17, 1.424, -1.445], [.301, .153, .012], 0, .37);
  for (let i = 0; i < 17; i++) {
    const h = .049 + .026 * Math.sin(i * .52);
    box(teal, [-.29 + i*.015, 1.37 + .466*h, -1.473 + .181*h], [.015, h, .004], 0, .37);
  }
  for (let i = 0; i < 4; i++) {
    box(i ? steel : gold, [-.049, 1.466 - i*.03, -1.437 - i*.01164], [.023, .014, .004], 0, .37);
  }
  box(ivory, [-.171, 1.474, -1.434], [.006, .035, .004], 0, .37);
  box(ivory, [-.171, 1.474, -1.434], [.035, .006, .004], 0, .37);
  tube(steel, [.35, 1.151, -1.54], [.35, 1.232, -1.772], .042);
  add(new TorusGeometry(.167, .016, 8, 28).rotateX(.34).translate(.35, 1.232, -1.772), rubber);
  for (const [x, y] of [[-.16, .043], [.16, .043], [0, -.167]]) {
    tube(steel, [.35, 1.232, -1.772], [.35 + x, 1.232 + .943*y, -1.772 + .334*y], .012);
  }
  tube(steel, [.082, 1.355, -1.39], [.082, 1.456, -1.48], .012);
  box(orange, [.082, 1.456, -1.48], [.053, .045, .069], .02);

  // Two restrained rescue cases forward of the helm.
  for (const x of [-.38, .38]) {
    box(rubber, [x, .629, .38], [.668, .08, .79], .022, -.068);
    box(orange, [x, .81, .368], [.613, .325, .738], .048, -.068);
    for (const z of [.145, .573]) box(navy, [x, .812 + .068*(z-.36), z], [.62, .365, .065], .022, -.068);
    box(ivory, [x, .98, .357], [.23, .012, .065], 0, -.068);
    box(ivory, [x, .981, .357], [.065, .012, .23], 0, -.068);
  }
  const mesh = new Mesh(mergeGeometries(pieces), new MeshStandardMaterial({
    vertexColors: true, metalness: .23, roughness: .51,
  }));
  pieces.forEach(piece => piece.dispose());
  return mesh;
}

export function mountHarborPatrolKit(root: Object3D) {
  const hull = root.getObjectByName("boat_rubber");
  const deck = root.getObjectByName("boat_floor");
  const motor = root.getObjectByName("boat_engine");
  const parts = hull?.parent;
  if (!parts || parts.parent !== root || parts.children.length !== 3 ||
      deck?.parent !== parts || motor?.parent !== parts || root.getObjectByName(equipmentName)) return;
  if (!(hull instanceof Mesh) || !(deck instanceof Mesh) || !(motor instanceof Mesh) ||
      ![hull, deck, motor].every(m => m.material instanceof MeshStandardMaterial) ||
      hull.geometry.attributes.position?.count !== 865 || !hull.geometry.attributes.uv ||
      deck.geometry.attributes.position?.count !== 36 || motor.geometry.attributes.position?.count !== 235) return;

  // Validate the actual stern deck in keel-local metres, independent of any parent transforms.
  parts.updateMatrix();
  const foot = new Vector3().fromBufferAttribute(deck.geometry.attributes.position, 1)
    .applyMatrix4(deck.matrix).applyMatrix4(parts.matrix);
  if (foot.distanceTo(new Vector3(.902, .536, -3.454)) > .005) return;

  const frame = new Group();
  frame.name = equipmentName;
  const hardware = marineEquipment();
  frame.add(hardware);
  const bar = fitPatrolLightbar(frame, .415, 2.42, -2.85);
  const map = collarPrint();
  const original = hull.geometry;
  const printed = map && printedCollar(original, parts.matrix.clone().multiply(hull.matrix));
  if (printed) hull.geometry = printed;
  const restore = [hull, deck, motor].map((mesh, i) => {
    const saved: MeshStandardMaterial = mesh.material;
    const material = saved.clone();
    material.onBeforeCompile = saved.onBeforeCompile;
    material.customProgramCacheKey = saved.customProgramCacheKey;
    material.color.set([map ? "#ffffff" : navy, "#87999c", rubber][i]);
    if (!i && map) material.map = map;
    mesh.material = material;
    return () => { mesh.material = saved; material.dispose(); };
  });
  root.add(frame);
  let disposed = false;
  return {
    update: bar.update,
    dispose() {
      if (disposed) return;
      disposed = true;
      frame.removeFromParent();
      bar.dispose();
      hardware.geometry.dispose();
      hardware.material.dispose();
      if (printed) { printed.dispose(); hull.geometry = original; }
      map?.dispose();
      restore.forEach(reset => reset());
    },
  };
}
