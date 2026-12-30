import { CanvasTexture, SRGBColorSpace, type Mesh, type Texture } from "three";

const graphics = new WeakMap<Texture, CanvasTexture>();

// The GT-R's doors are separate islands, both reading left to right. The
// hood and roof are packed at different rotations. Replace the entire atlas
// so the donor's graphics don't show through at smaller mip levels.
export function gtrLivery(node: Mesh, source: Texture) {
  const { attributes, index } = node.geometry;
  if (node.name !== "Ultimatelod14" || attributes.position?.count !== 11199 ||
      attributes.uv?.count !== 11199 || index?.count !== 43014 || typeof document === "undefined") return;
  const existing = graphics.get(source);
  if (existing) return existing.clone();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const navy = "#10263f", pearl = "#f3f3e9", sea = "#21c4ba", gold = "#ffc367";
  ctx.scale(canvas.width / 1000, canvas.height / 1000);
  ctx.fillStyle = navy;
  ctx.fillRect(0, 0, 1000, 1000);
  const label = (text: string, x: number, y: number, width: number, h: number, color: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.font = '900 100px Arial, "DejaVu Sans", sans-serif';
    ctx.textAlign = "center";
    ctx.fillStyle = color;
    ctx.scale(width / ctx.measureText(text).width, h / 72);
    ctx.fillText(text, 0, 36);
    ctx.restore();
  };
  // Pearl doors, two fine horizon lines and a rising wave at the rear.
  for (const [x, y, sign] of [[486, 511, 1], [153, 710, -1]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = pearl;
    ctx.fillRect(-153, -88, 306, 176);
    ctx.save();
    ctx.scale(sign, 1);
    for (const [offset, color] of [[0, gold], [3, pearl], [5, sea], [16, navy]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-153, 42 + offset);
      ctx.bezierCurveTo(-34, 28 + offset, 70, 64 + offset, 153, -27 + offset);
      ctx.lineTo(153, 88);
      ctx.lineTo(-153, 88);
      ctx.fill();
    }
    ctx.restore();
    ctx.transform(1, -.055 * sign, -.19, 1, -sign * 5, 0);
    label("A V E N S K Y", 0, -44, 124, 11, navy);
    label("POLICE", 0, -10, 220, 44, navy);
    label("B A Y   P A T R O L", 0, 25, 118, 9, navy);
    ctx.restore();
  }

  // Coastal sun and surf inside a gold-edged harbor shield.
  ctx.save();
  ctx.translate(139, 174);
  ctx.rotate(Math.PI / 2);
  for (const [r, color] of [[1, gold], [.935, navy]] as const) {
    ctx.save();
    ctx.scale(r, r);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-52, -47);
    ctx.lineTo(0, -57);
    ctx.lineTo(52, -47);
    ctx.bezierCurveTo(52, 20, 41, 37, 0, 60);
    ctx.bezierCurveTo(-41, 37, -52, 20, -52, -47);
    ctx.fill();
    ctx.restore();
  }
  label("AVENSKY", 0, -34, 79, 11, pearl);
  ctx.beginPath();
  ctx.arc(0, -2, 19, Math.PI, 2 * Math.PI);
  ctx.fillStyle = gold;
  ctx.fill();
  for (const y of [0, 9]) {
    ctx.fillStyle = sea;
    ctx.beginPath();
    ctx.moveTo(-39, y + 3);
    ctx.bezierCurveTo(-11, y - 15, 6, y + 15, 39, y - 3);
    ctx.bezierCurveTo(6, y + 27, -11, y - 2, -39, y + 3);
    ctx.fill();
  }
  label("POLICE", 0, 27, 52, 10, pearl);
  ctx.restore();

  ctx.save();
  ctx.translate(237, 480);
  ctx.rotate(-Math.PI / 2);
  label("935", 0, 0, 140, 51, pearl);
  ctx.restore();
  label("935", 495, 675, 55, 21, pearl);
  label("935", 798, 756, 55, 21, pearl);
  for (const [x, y, rotation] of [[499, 266, -Math.PI], [809, 519, -Math.PI / 2]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.transform(1, 0, -.22, 1, 0, 0);
    label("9-1-1", 0, 0, 48, 14, pearl);
    ctx.fillStyle = sea;
    ctx.fillRect(-42, -7, 8, 14);
    ctx.fillStyle = gold;
    ctx.fillRect(-31, -7, 3, 14);
    ctx.restore();
  }
  label("P O L I C E", 825, 249, 159, 26, pearl);
  ctx.fillStyle = sea;
  ctx.fillRect(733, 270, 184, 4);
  ctx.fillStyle = gold;
  ctx.fillRect(733, 278, 184, 2);

  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.flipY = source.flipY;
  map.wrapS = source.wrapS;
  map.wrapT = source.wrapT;
  map.channel = source.channel;
  map.offset.copy(source.offset);
  map.repeat.copy(source.repeat);
  map.center.copy(source.center);
  map.rotation = source.rotation;
  graphics.set(source, map);
  return map.clone();
}
