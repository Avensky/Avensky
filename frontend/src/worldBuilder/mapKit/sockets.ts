import { roadProfile, type TrafficSocket } from "../roads/roadProfiles.ts";
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { kitAsset, type KitAsset, type Socket } from "./catalog.ts";

function rotate(p: V3, yaw: number): V3 {
  const a = (yaw * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]];
}
type SocketAsset = {size:V3; sockets:TrafficSocket[]; outward?:boolean};
function socketAsset(item: LayoutObject): SocketAsset | null | undefined {
  if (item.terrain?.traffic === "street-approach") {
    // The first cross section is the exposed mouth of the complete kit. The
    // second cross section is the fork inside the kit, behind its splitter.
    const [a,b,c,d] = item.terrain.points;
    const x = (a[0]+b[0]-c[0]-d[0])*item.size[0], z = (a[2]+b[2]-c[2]-d[2])*item.size[2];
    const length = Math.hypot(x,z);
    if (!length) return null;
    const position = a.map((v,k) => (v+b[k])*item.size[k]/2) as V3;
    const socket: TrafficSocket = {position, forwardXZ:[x/length,z/length], traffic:{inbound:1,outbound:1},
      widthM:Math.hypot((a[0]-b[0])*item.size[0],(a[2]-b[2])*item.size[2])};
    return {size:item.size,sockets:[socket],outward:true};
  }
  const id = item.piece;
  const spec=roadProfile(id);
  return spec ? {size:spec.piece.size,sockets:spec.sockets,outward:true} : kitAsset(id);
}
export function hasRoadSockets(item:LayoutObject) {
  return !!socketAsset(item)?.sockets.length;
}
function socketFrame(item: LayoutObject, asset: SocketAsset, socket: Socket) {
  const scale = item.size.map((v, i) => v / asset.size[i]);
  const local = socket.position.map((v, i) => v * scale[i]) as V3;
  const [x, z] = socket.forwardXZ;
  // Compute the heading perpendicular to the scaled mouth, including nonuniform resizing.
  const widthFactor = Math.hypot(z * scale[0], x * scale[2]);
  return {
    local,
    heading: (Math.atan2(x * scale[2], z * scale[0]) * 180) / Math.PI,
    width: socket.widthM * widthFactor,
  };
}
export function worldSocket(
  item: LayoutObject,
  asset: KitAsset,
  socket: Socket,
) {
  const frame = socketFrame(item, asset, socket);
  const offset = rotate(frame.local, item.yaw);
  return {
    position: item.position.map((v, k) => v + offset[k]) as V3,
    heading: item.yaw + frame.heading,
    width: frame.width,
  };
}
type SocketHit = {
  position: V3;
  yaw: number;
  distance: number;
  id: string;
  lock: { kind: "socket"; moving: number; fixed: number };
};
export function snapKitSockets(
  item: LayoutObject,
  desired: V3,
  objects: LayoutObject[],
  radius: number,
) {
  const asset = socketAsset(item);
  if (!asset?.sockets.length) return null;
  let best: SocketHit | null = null;
  for (const other of objects) {
    if (other.id === item.id) continue;
    const fixed = socketAsset(other);
    if (!fixed?.sockets.length) continue;
    for (const [i, input] of asset.sockets.entries()) {
      const a = socketFrame(item, asset, input),
        current = rotate(a.local, item.yaw);
      for (const [j, target] of fixed.sockets.entries()) {
        const aFlow=input.traffic, bFlow=target.traffic;
        if (aFlow && bFlow) {
          if (aFlow.inbound!==bFlow.outbound || aFlow.outbound!==bFlow.inbound) continue;
        } else {
          const known=aFlow ?? bFlow;
          if (known && known.inbound!==known.outbound) continue;
        }
        const b = socketFrame(other, fixed, target);
        if (
          Math.abs(a.width - b.width) >
          Math.max(0.2, 0.05 * Math.min(a.width, b.width))
        )
          continue;
        const offset = rotate(b.local, other.yaw);
        const anchor = other.position.map((v, k) => v + offset[k]) as V3;
        const dx = anchor[0] - desired[0] - current[0],
          dz = anchor[2] - desired[2] - current[2];
        const planar = Math.hypot(dx, dz),
          vertical = Math.abs(anchor[1] - desired[1] - current[1]);
        // Only connect sockets that meet at the current construction height.
        // A loose vertical tolerance silently moved elevated bridge pieces to
        // ground-level sockets from another floor.
        if (planar > radius || vertical > 1) continue;
        // Legacy kit tangents follow the centerline at both ends. Profile mouths point outward.
        const inputFlip = "outward" in asset || i!==0 ? 0 : 180;
        const targetFlip = "outward" in fixed || j!==0 ? 0 : 180;
        const yaw =
          ((((other.yaw + b.heading - a.heading + 180 + targetFlip - inputFlip + 540) %
            360) +
            360) %
            360) -
          180;
        const turn = Math.abs(
          ((((yaw - item.yaw + 540) % 360) + 360) % 360) - 180,
        );
        const distance = planar + 0.1 * vertical + 0.002 * turn;
        if (best && distance >= best.distance) continue;
        const local = rotate(a.local, yaw);
        best = {
          position: anchor.map((v, k) => v - local[k]) as V3,
          yaw,
          distance,
          id: other.id,
          lock: { kind: "socket", moving: i, fixed: j },
        };
      }
    }
  }
  return best;
}
