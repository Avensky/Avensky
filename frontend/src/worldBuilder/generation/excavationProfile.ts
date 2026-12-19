import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

export const floorOverlap = (width: number) => .18 + width * .14;
/** Recover the true join inside the overlapping floor slabs, including old
 * excavations. The physical incline shears Y along the slab's local X. */

export function excavationRun(item: LayoutObject) {
  const part = item.parts[0];
  if (!part || part.shape !== "box" || part.solid === false)
    return null;
  // The regional bay bores use local X on both flat and sloped chords.
  // Their centered floor includes a small miter overlap at both ends.
  if (item.id.startsWith("south-bay-tube-road-") || item.id.startsWith("south-bay-glass-run-road-") ||
      item.id==="south-bay-glass-run-access") {
    const overlap=item.id.startsWith("south-bay-glass-run-road-")?1.6:.28;
    const length=item.size[0]-overlap, width=item.size[2], yaw=item.yaw*Math.PI/180;
    const rise=(part.rise??0)*item.size[1]*length/item.size[0];
    const top=item.position[1]+(part.position[1]+part.size[1]/2)*item.size[1];
    const end=(sign:number):V3=>[item.position[0]+sign*Math.cos(yaw)*length/2,
      top+sign*rise/2,item.position[2]-sign*Math.sin(yaw)*length/2];
    return {a:end(-1),b:end(1),width};
  }
  const inclined = Boolean(part.rise), span = item.size[inclined ? 0 : 2], outer = item.size[inclined ? 2 : 0];
  const ramp = item.piece === "exchange-ramp";
  const width = ramp ? outer : (outer - 2) * Math.cos(Math.PI / 6);
  const length = span - (ramp ? 0 : floorOverlap(width));
  if (width <= 0 || length <= 0)
    return null;
  // A fitted slab can be shorter than the editing envelope. Recover its
  // gradient from the actual solid, then sample the original lane sockets.
  const landed = inclined && item.id.startsWith("bin-") && item.parts[1]?.solid===true;
  const start=landed ? Math.max(-length/2,(part.position[0]-part.size[0]/2)*span) : -length/2;
  const finish=landed ? Math.min(length/2,(part.position[0]+part.size[0]/2)*span) : length/2;
  const rise = (part.rise ?? 0) * item.size[1] * (finish-start) / (span * part.size[0]);
  const yaw = (item.yaw + (inclined ? 90 : 0)) * Math.PI / 180;
  const top = item.position[1] + (part.position[1] + part.size[1] / 2) * item.size[1]
    - (inclined ? (part.position[0]*span-(start+finish)/2)*rise/(finish-start) : 0);
  const end = (side: number): V3 => [item.position[0] + side * Math.sin(yaw) * length / 2,
    top + side * rise / 2, item.position[2] + side * Math.cos(yaw) * length / 2];
  return { a: end(-1), b: end(1), width };
}
