import type { LayoutObject, Piece, V3 } from "../document/layoutDocument.ts";
import { terrainPatch, validateTerrain } from "../document/terrainGrid.ts";
import { fixtureDamage } from "../generation/fixturePieces.ts";
import { streetProp } from "../props/streetPropCatalog.ts";
import { controlFixture, roadProfile } from "./roadProfiles.ts";
import { controlPieces, streetControls } from "./streetControls.ts";

type End = "start" | "end";
export type StreetApproaches = Partial<Record<End, { stop?: boolean; lamp?: boolean }>>;
const street = roadProfile("section-street-2")!;
const stop = controlPieces.find(p => p.id === "regional-stop")!;
const lamp = streetProp("harbor-lamp")!;

// Copy only these measured fixtures. The sector compiler also runs in
// road reviews, which do not load the full World Builder asset library.
function fixture(piece: Piece, id: string, position: V3, angle: number): LayoutObject {
  const damage = fixtureDamage(piece.id);
  return { id, piece: piece.id, name: piece.label, position, yaw: angle * 180 / Math.PI,
    size: [...piece.size], parts: structuredClone(piece.parts), color: piece.color,
    solid: piece.solid !== false, locked: false, ...(damage && { destruction: damage }) };
}

function valid(value: unknown, keys: string[]) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every(key => keys.includes(key));
}

export function placeApproachFixtures(id: string, controls: StreetApproaches, guide: V3[],
    lanes: { points: V3[] }[], paint: (index: number, end: End, fraction: number) => V3) {
  if (!valid(controls, ["start", "end"])) throw Error("Check local street controls.");
  const objects: LayoutObject[] = [];
  function checkPole(x: number, z: number) {
    for (let i = 1; i < guide.length; i++) {
      const a = guide[i-1], b = guide[i], dx = b[0]-a[0], dz = b[2]-a[2];
      const t = Math.max(0, Math.min(1, ((x-a[0])*dx + (z-a[2])*dz)/(dx*dx + dz*dz)));
      if (Math.hypot(x-a[0]-t*dx, z-a[2]-t*dz) < street.width/2 + .3) {
        throw Error("Increase the curve radius for the street fixture.");
      }
    }
  }
  for (const end of ["start", "end"] as const) {
    const request = controls[end];
    if (request === undefined) continue;
    if (!valid(request, ["stop","lamp"]) || Object.values(request).some(v => typeof v !== "boolean")) {
      throw Error("Choose a stop sign or street lamp for the approach.");
    }
    const prefix = id + "-" + end;
    // Measure back from the actual incoming lane endpoint. The local
    // tangent and height can differ at the lamp and at the stop bar.
    const points = lanes[end === "start" ? 0 : 1].points.slice().reverse();
    const index = (i: number) => end === "start" ? i : points.length - 1 - i;
    function sample(back: number) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i-1], b = points[i];
        const dx = b[0]-a[0], dz = b[2]-a[2], length = Math.hypot(dx,dz);
        if (back > length) { back -= length; continue; }
        const t = back / length;
        const at = (p: V3, q: V3): V3 => [
          p[0]+t*(q[0]-p[0]), p[1]+t*(q[1]-p[1]), p[2]+t*(q[2]-p[2]),
        ];
        const edge = (f: number) => at(paint(index(i-1),end,f),paint(index(i),end,f));
        return { point: at(a,b), facing: Math.atan2(dx,dz), row: [edge(.945),edge(.055)], i };
      }
      throw Error("Approach too short for the requested street fixture.");
    }
    if (request.stop) {
      // Match the junction profile's 40 cm inbound bar, 1.35 m from
      // the socket. Preserve every intervening grade or curve station.
      const near = sample(1.15), far = sample(1.55), line = sample(1.35);
      const rows = [near.row];
      for (let i = near.i; i < far.i; i++) {
        const p = paint(index(i),end,.945);
        if (Math.hypot(p[0]-near.row[0][0],p[2]-near.row[0][2]) > .001 &&
            Math.hypot(p[0]-far.row[0][0],p[2]-far.row[0][2]) > .001)
          rows.push([p,paint(index(i),end,.055)]);
      }
      rows.push(far.row);
      if (end === "end") rows.reverse();
      const bar = terrainPatch(prefix + "-bar", "Stop line", rows, "#e9e6cd");
      bar.solid = false;
      validateTerrain(bar.terrain);
      const sign = fixture(stop, prefix + "-stop", [0,0,0], line.facing);
      // Invert the same detector offset used by driving and the editor.
      const offset = streetControls(sign)[0].stopLine;
      sign.position = line.point.map((v,j) => v - offset[j]) as V3;
      checkPole(sign.position[0], sign.position[2]);
      objects.push(sign, bar);
    }
    if (request.lamp) {
      const { point: [x,y,z], facing } = sample(5.35);
      const [verge] = controlFixture([0,1],street.width,street.piece.size[2],"stop").base;
      const reach = verge - (street.median + street.laneWidth)/2;
      const c = Math.cos(facing), s = Math.sin(facing);
      checkPole(x+c*reach, z-s*reach);
      // Measured +Z is the shaft, -Z the lens. Face the lens inward.
      const pivot = reach - lamp.parts[0].position[2] * lamp.size[2];
      objects.push(fixture(lamp, prefix + "-lamp", [x+c*pivot,y,z-s*pivot], Math.atan2(c,-s)));
    }
  }
  return objects;
}
