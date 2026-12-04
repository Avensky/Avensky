import stations from "../../../../avenlab-server/src/assets/models/highway-lamps.json" with { type: "json" };
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { kitAsset } from "../mapKit/catalog.ts";
import { fixtureDamage } from "./fixturePieces.ts";

export function lampStations(piece: string): number[][] {
  return Object.hasOwn(stations, piece) ? stations[piece as keyof typeof stations] : [];
}

export const lampId = (parent: string, index: number) => `@${parent}:lamp${index}`;

// Runtime-only, in the inlet frame. Keep the serialized road as one editable object.
export type HighwayLamp = LayoutObject & { lensOffset: V3 };
export function withHighwayLamps(objects: LayoutObject[]) {
  const lamps: HighwayLamp[] = [];
  for (const parent of objects) {
    const rows = lampStations(parent.piece);
    if (!rows.length) continue;
    const native = kitAsset(parent.piece)!.size;
    const [sx, sy, sz] = parent.size.map((v, i) => v / native[i]);
    const yaw = parent.yaw * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
    rows.forEach(([x,y,z,u,v,w], index) => {
      lamps.push({
        id: lampId(parent.id, index), name: "Highway lamp", piece: "highway-lamp",
        position: [parent.position[0]+x*sx*c+z*sz*s, parent.position[1]+y*sy, parent.position[2]+z*sz*c-x*sx*s],
        lensOffset: [(u-x)*sx, (v-y)*sy, (w-z)*sz],
        size: [.24*sx, 9.6*sy, .24*sz], yaw: parent.yaw, color: "#88959a",
        parts: [{ shape: "box", position: [0,.5,0], size: [1,1,1] }],
        solid: parent.solid, locked: false,
        destruction: parent.destruction?.enabled === false ? parent.destruction : fixtureDamage("highway-lamp"),
      });
    });
  }
  return lamps.length ? objects.concat(lamps) : objects;
}
