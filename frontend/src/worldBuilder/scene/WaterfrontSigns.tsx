import { useEffect, useMemo } from "react";
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, SRGBColorSpace } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { signNames, waterfrontSign } from "../generation/waterfrontSigns";

const sheetWidth = 1024, rowHeight = 80, sheetHeight = 2 ** Math.ceil(Math.log2(signNames.length * rowHeight));
function signSheet() {
  const canvas = document.createElement("canvas");
  canvas.width = sheetWidth;
  canvas.height = sheetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.font = "600 54px Georgia, serif";
  ctx.fillStyle = "#fff4da";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const widths = signNames.map((name, row) => {
    ctx.fillText(name, sheetWidth / 2, rowHeight * (row + .5), sheetWidth - 12);
    return Math.min(ctx.measureText(name).width + 8, sheetWidth);
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, widths };
}

// All letters in the district share one transparent cutout draw. Size their
// quads in metres before applying the placement so condensed street layouts
// and resized buildings retain the typeface's original proportions.
function lettering(items: LayoutObject[], widths: number[], local: boolean) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  for (const item of items) {
    const sign = waterfrontSign(item);
    if (!sign) continue;
    const { row, plate } = sign, [w, h, d] = item.size;
    const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const width = Math.min(plate.size[0] * w * .93, plate.size[1] * h * .93 * widths[row] / rowHeight);
    const height = width * rowHeight / widths[row], first = positions.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = plate.position[0] * w + u * width / 2;
      const y = plate.position[1] * h + v * height / 2;
      const z = (plate.position[2] + plate.size[2] / 2) * d + .018;
      if (local) positions.push(x / w, y / h, z / d);
      else positions.push(item.position[0] + c * x + s * z, item.position[1] + y, item.position[2] - s * x + c * z);
      uv.push(.5 + u * widths[row] / (2 * sheetWidth), 1 - (row + (1 - v) / 2) * rowHeight / sheetHeight);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function WaterfrontSigns({ items, local = false }: { items: LayoutObject[]; local?: boolean }) {
  const sheet = useMemo(() => signSheet(), []);
  const geometry = useMemo(() => sheet && lettering(items, sheet.widths, local), [items, sheet, local]);
  useEffect(() => () => sheet?.texture.dispose(), [sheet]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry || !sheet) return null;
  return <mesh name="Waterfront entrance lettering" geometry={geometry} raycast={() => {}}>
    <meshBasicMaterial map={sheet.texture} alphaTest={.32} toneMapped={false}/>
  </mesh>;
}
