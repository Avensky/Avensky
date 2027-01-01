import { hidePlantProxies, plantPlacements } from "./palmPlacements.ts";
import { bayColors } from "./bayColors.ts";
import type { BufferGeometry } from "three";

type SectorLayer = { layer: number; geometry: BufferGeometry };
type Vehicle = { x: number; z: number; yaw: number; y?: number };
type Pose = Vehicle & { y: number };

const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
function rgba(r: number, g: number, b: number) {
  return littleEndian ? (255 << 24 | b << 16 | g << 8 | r) >>> 0 : (r << 24 | g << 16 | b << 8 | 255) >>> 0;
}

const surfaceColors = [[0, 0, 0], [153, 140, 107], [77, 87, 91], [239, 234, 208], [245, 192, 83], [143, 142, 93], [51, 118, 134],
  ...bayColors.map(c => [c >> 16, (c >> 8) & 255, c & 255])];
const background = rgba(30, 45, 46);
const tiltSin = .40;
const tiltCos = Math.sqrt(1 - tiltSin*tiltSin);
const meshes = new WeakMap<BufferGeometry, ReturnType<typeof prepare>>();
const surfaces = new WeakMap<CanvasRenderingContext2D, ReturnType<typeof rasterTarget>>();

// The installed sectors are immutable and contain world-space metre coordinates.
function prepare(geometry: BufferGeometry, layer: number) {
  const points = geometry.getAttribute("position");
  // The software rasterizer has no textured asset loader. Keep legacy
  // placement silhouettes out of this camera, even on mixed batches.
  const batch = [{geometry}];
  const sites = plantPlacements(batch);
  if (sites.length) hidePlantProxies(batch, new Set(sites));
  const index = geometry.getIndex();
  const coords = new Float32Array(points.count * 3);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < points.count; ++i) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const offset = 3 * i;
    coords[offset] = x; coords[offset+1] = y; coords[offset+2] = z;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  const all = index?.array ?? Uint32Array.from({ length: points.count }, (_, i) => i);
  const {start, count} = geometry.drawRange;
  const faces = all.subarray(start, start + count);
  const colors = new Uint32Array(Math.floor(faces.length / 3));
  const [r, g, b] = surfaceColors[layer];
  const waterTint = layer === 6 ? geometry.getAttribute("color") : undefined;
  for (let i = 0; i < colors.length; ++i) {
    const a = 3 * faces[3*i], d = 3 * faces[3*i+1], e = 3 * faces[3*i+2];
    if (waterTint) {
      // Each shoreline cell fades across the same linear color ramp
      // as the live view. The software view stores sRGB pixels.
      const tint = (channel:number) => Math.pow((waterTint.getComponent(a/3,channel) +
        waterTint.getComponent(d/3,channel) + waterTint.getComponent(e/3,channel))/3, 1/2.2);
      colors[i] = rgba(Math.round(r*tint(0)), Math.round(g*tint(1)), Math.round(b*tint(2)));
      continue;
    }
    const ux = coords[d]-coords[a], uy = coords[d+1]-coords[a+1], uz = coords[d+2]-coords[a+2];
    const vx = coords[e]-coords[a], vy = coords[e+1]-coords[a+1], vz = coords[e+2]-coords[a+2];
    const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    // Fixed world light makes the two sides of a graded bank readable during turns.
    const light = (nx * -.47 + ny * .78 + nz * .41) * (ny < 0 ? -1 : 1) / length;
    const shade = layer <= 2 || layer === 5 || layer >= 7 ? .73 + .29 * light : 1;
    colors[i] = rgba(Math.round(r*shade), Math.round(g*shade), Math.round(b*shade));
  }
  return { coords, faces, colors, minX, maxX, minY, maxY, minZ, maxZ, projected: new Float32Array(2 * points.count) };
}

function rasterTarget(owner: HTMLCanvasElement, width: number, height: number) {
  const canvas = owner.ownerDocument.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("2D road view unavailable");
  const image = context.createImageData(width, height);
  return { canvas, context, image, color: new Uint32Array(image.data.buffer), depth: new Float32Array(width*height) };
}

type Raster = ReturnType<typeof rasterTarget>;
type Mesh = ReturnType<typeof prepare>;

// A per-pixel elevation test keeps paint on its own road and leaves bridge openings intact.
function rasterize(target: Raster, mesh: Mesh, layer: number, pose: Pose,
  sin: number, cos: number, scale: number, anchorX: number, anchorY: number) {
  const { width, height } = target.canvas;
  const { coords, faces, colors, projected } = mesh;
  for (let i = 0, j = 0; i < coords.length; i += 3, j += 2) {
    const x = coords[i]-pose.x, y = coords[i+1]-pose.y, z = coords[i+2]-pose.z;
    // Native +steer turns toward local -X. At yaw zero the driver looks along +Z.
    projected[j] = anchorX + (-x*cos + z*sin)*scale;
    projected[j+1] = anchorY - ((x*sin + z*cos)*tiltCos + y*tiltSin)*scale;
  }
  const bias = layer >= 5 ? -.01 : layer * .003;
  for (let tri = 0; tri < colors.length; ++tri) {
    const a = faces[3*tri], b = faces[3*tri+1], c = faces[3*tri+2];
    const x0 = projected[2*a], y0 = projected[2*a+1];
    const x1 = projected[2*b], y1 = projected[2*b+1];
    const x2 = projected[2*c], y2 = projected[2*c+1];
    const left = Math.max(0, Math.ceil(Math.min(x0,x1,x2)-.5));
    const right = Math.min(width-1, Math.floor(Math.max(x0,x1,x2)-.5));
    const top = Math.max(0, Math.ceil(Math.min(y0,y1,y2)-.5));
    const bottom = Math.min(height-1, Math.floor(Math.max(y0,y1,y2)-.5));
    if (left > right || top > bottom) continue;
    const dx1 = x1-x0, dy1 = y1-y0, dx2 = x2-x0, dy2 = y2-y0;
    const determinant = dx1*dy2 - dy1*dx2;
    if (Math.abs(determinant) < .00001) continue;
    const inverse = 1/determinant;
    const du = dy2 * inverse, dv = -dy1 * inverse;
    const h0 = coords[3*a+1]+bias, dh1 = coords[3*b+1]+bias-h0, dh2 = coords[3*c+1]+bias-h0;
    const dh = du*dh1+dv*dh2;
    const px = left+.5-x0;
    for (let y = top; y <= bottom; ++y) {
      const py = y+.5-y0;
      let u = (px*dy2 - py*dx2)*inverse, v = (dx1*py - dy1*px)*inverse;
      let elevation = h0 + u*dh1 + v*dh2, p = y*width+left;
      for (let x = left; x <= right; ++x, ++p, u += du, v += dv, elevation += dh) {
        if (u >= -.000001 && v >= -.000001 && u+v <= 1.000001 && elevation >= target.depth[p]) {
          target.color[p] = colors[tri];
          target.depth[p] = elevation;
        }
      }
    }
  }
}

function car(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number, local: boolean, covered: boolean) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle); ctx.scale(size, size);
  ctx.fillStyle = local ? (covered ? "#245750" : "#69f1d1") : "#e5b881";
  ctx.strokeStyle = covered ? "#c0ece2" : "#102727"; ctx.lineWidth = .18;
  if (covered) ctx.setLineDash([.38,.23]);
  ctx.beginPath(); ctx.moveTo(-.73,-2.08); ctx.quadraticCurveTo(0,-2.34,.73,-2.08);
  ctx.lineTo(.89,-1.22); ctx.lineTo(.85,1.77); ctx.quadraticCurveTo(0,2.10,-.85,1.77);
  ctx.lineTo(-.89,-1.22); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#18393c";
  ctx.beginPath(); ctx.moveTo(-.60,-.91); ctx.lineTo(.60,-.91); ctx.lineTo(.50,-.31); ctx.lineTo(-.50,-.31); ctx.closePath(); ctx.fill();
  ctx.fillRect(-.48,.80,.96,.30);
  ctx.restore();
}

export function drawRoadView(ctx: CanvasRenderingContext2D, layers: Iterable<SectorLayer[]>, pose: Pose, others: Vehicle[] = [],
  beforeScale?: () => void): void {
  const { width, height } = ctx.canvas;
  if (!width || !height) return;
  // Bound software fill cost on large and high-density displays; the vehicle and scale stay sharp.
  const ratio = Math.min(1, 840/Math.max(width,height));
  const rw = Math.max(1,Math.round(width*ratio)), rh = Math.max(1,Math.round(height*ratio));
  let target = surfaces.get(ctx);
  if (!target || target.canvas.width !== rw || target.canvas.height !== rh) {
    target = rasterTarget(ctx.canvas,rw,rh);
    surfaces.set(ctx,target);
  }
  const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw);
  const pxPerM = Math.min(width/78, height/90);
  const cx = width*.5, cy = height*.66;
  const rs = pxPerM*rw/width;
  target.color.fill(background); target.depth.fill(-Infinity);
  for (const sector of layers) {
    for (const {layer,geometry} of sector) {
      if (layer < 1 || layer >= surfaceColors.length || !geometry.hasAttribute("position")) continue;
      let mesh = meshes.get(geometry);
      if (!mesh) {
        mesh = prepare(geometry,layer);
        meshes.set(geometry,mesh);
      }
      const rise = Math.max(Math.abs(mesh.maxY-pose.y),Math.abs(mesh.minY-pose.y));
      const reach = Math.hypot(width*.5,Math.max(cy,height-cy))/(pxPerM*tiltCos) + rise*tiltSin/tiltCos;
      if (mesh.minX > pose.x+reach || mesh.maxX < pose.x-reach || mesh.minZ > pose.z+reach || mesh.maxZ < pose.z-reach) continue;
      rasterize(target,mesh,layer,pose,sin,cos,rs,rw*.5,rh*.66);
    }
  }
  target.context.putImageData(target.image,0,0);
  ctx.save();
  ctx.setTransform(1,0,0,1,0,0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.imageSmoothingEnabled = true; ctx.drawImage(target.canvas,0,0,width,height);
  const covered = (x: number, y: number, elevation: number) => {
    const ix = Math.floor(x*rw/width), iy = Math.floor(y*rh/height);
    return ix >= 0 && ix < rw && iy >= 0 && iy < rh && target.depth[iy*rw+ix] > elevation+1.5;
  };
  const size = Math.max(pxPerM, Math.min(width,height)*.006);
  for (const other of others) {
    const dx = other.x-pose.x, dz = other.z-pose.z, elevation = other.y ?? pose.y;
    const x = cx + (-dx*cos + dz*sin)*pxPerM;
    const y = cy - ((dx*sin + dz*cos)*tiltCos + (elevation-pose.y)*tiltSin)*pxPerM;
    if (x < -size*3 || x > width+size*3 || y < -size*3 || y > height+size*3) continue;
    car(ctx,x,y,pose.yaw-other.yaw,size,false,other.y !== undefined && covered(x,y,elevation));
  }
  car(ctx,cx,cy,0,size,true,covered(cx,cy,pose.y));
  beforeScale?.();
  const ui = Math.max(.75,Math.min(width,height)/620);
  const tick = 10*pxPerM, sx = 16*ui, sy = height-16*ui;
  ctx.fillStyle = "rgba(15,28,30,.84)"; ctx.fillRect(sx-6*ui,sy-24*ui,tick+12*ui,31*ui);
  ctx.fillStyle = "#e7eeea"; ctx.font = `600 ${11*ui}px system-ui,sans-serif`; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
  ctx.fillText("10 m",sx,sy-5*ui); ctx.strokeStyle = "#dce8e4"; ctx.lineWidth = 1.25*ui;
  ctx.beginPath(); ctx.moveTo(sx,sy-4*ui); ctx.lineTo(sx,sy); ctx.lineTo(sx+tick,sy); ctx.lineTo(sx+tick,sy-4*ui); ctx.stroke();
  ctx.restore();
}
