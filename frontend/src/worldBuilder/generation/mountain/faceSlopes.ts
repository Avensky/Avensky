import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { terrainFaces } from "../landSurvey.ts";

type Face = {
  tile: number; row: number; column: number; triangle: number;
  grade: number; crossfall: number;
};
type Change = { from: Face; to: Face; magnitude: number };

function slopes([a,b,c]: V3[], x: number, z: number) {
  const dx=b[0]-a[0], dz=b[2]-a[2], dy=b[1]-a[1];
  const ex=c[0]-a[0], ez=c[2]-a[2], ey=c[1]-a[1];
  const det=dx*ez-dz*ex;
  // Solve the collision plane, not the skewed longitudinal grid edge.
  const gx=(dy*ez-dz*ey)/det, gz=(dx*ey-dy*ex)/det;
  const grade=gx*x+gz*z, crossfall=gz*x-gx*z;
  if (!(det<0) || !Number.isFinite(grade) || !Number.isFinite(crossfall))
    throw Error("Invalid sculpt face");
  return {grade,crossfall};
}

/** Signed rise/run along the pavement and towards its positive normal.
 * Input is the ordered, seam-checked preview. Report changes on shared
 * edges, including the pavement boundary but excluding pavement interiors.
 */
export function shoulderSlopes(tiles: LayoutObject[], pavementColumn: number) {
  const cells=(tiles[0]?.terrain?.columns ?? 0)-1;
  if (!Number.isInteger(pavementColumn) || pavementColumn<1 || pavementColumn>=cells-1)
    throw Error("Missing sculpt shoulders");
  const sides=[-1,1].map(side => ({
    side, faces:0, maxGrade:0, maxCrossfall:0,
    gradeFace:null as Face|null, crossfallFace:null as Face|null,
    gradeChange:null as Change|null, crossfallChange:null as Change|null,
  }));
  function compare(from: Face, to: Face) {
    const side=sides[Math.min(from.column,to.column)<pavementColumn ? 1 : 0];
    const grade=Math.abs(to.grade-from.grade);
    const crossfall=Math.abs(to.crossfall-from.crossfall);
    if (!side.gradeChange || grade>side.gradeChange.magnitude)
      side.gradeChange={from,to,magnitude:grade};
    if (!side.crossfallChange || crossfall>side.crossfallChange.magnitude)
      side.crossfallChange={from,to,magnitude:crossfall};
  }

  let row=0;
  const outgoing: Face[]=[];
  for (const [tile,grid] of tiles.entries()) {
    const faces=[...terrainFaces([grid])];
    if (grid.terrain?.columns!==cells+1 || !faces.length || faces.length%(2*cells))
      throw Error("Inconsistent sculpt tiles");
    for (let start=0;start<faces.length;start+=2*cells,row++) {
      const p=start+2*pavementColumn;
      const [a,b,c]=faces[p], d=faces[p+1][2];
      const dx=(b[0]-a[0])+(d[0]-c[0]), dz=(b[2]-a[2])+(d[2]-c[2]);
      const run=Math.hypot(dx,dz);
      for (let column=0;column<cells;column++) {
        const [first,last]=[0,1].map(triangle=>({
          tile,row,column,triangle,
          ...slopes(faces[start+2*column+triangle],dx/run,dz/run),
        }));
        if (column!==pavementColumn) {
          const side=sides[column<pavementColumn ? 1 : 0];
          side.faces+=2;
          for (const face of [first,last]) {
            if (!side.gradeFace || Math.abs(face.grade)>side.maxGrade) {
              side.gradeFace=face;
              side.maxGrade=Math.abs(face.grade);
            }
            if (!side.crossfallFace || Math.abs(face.crossfall)>side.maxCrossfall) {
              side.crossfallFace=face;
              side.maxCrossfall=Math.abs(face.crossfall);
            }
          }
          compare(first,last);
          if (row) compare(outgoing[column],first);
        }
        if (column) compare(outgoing[column-1],first);
        outgoing[column]=last;
      }
    }
  }
  return sides;
}
