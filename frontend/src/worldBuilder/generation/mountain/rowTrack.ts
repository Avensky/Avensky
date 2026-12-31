import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { terrainFaces } from "../landSurvey.ts";

/** Companion path at a constant fraction across one emitted pavement strip.
 * Use the design half-width so mitered rows retain their lateral proportions.
 * The sculpt stores the positive normal on the first side of the pavement. */
export function emittedRowTrack({proposed,pavementColumn}: {proposed:LayoutObject; pavementColumn:number},
    halfWidthM:number, offsetM:number): V3[] {
  const grid=proposed.terrain;
  if (!grid || !Number.isInteger(pavementColumn) || pavementColumn<0 || pavementColumn>=grid.columns-1)
    throw Error("Invalid pavement column");
  if (!Number.isFinite(halfWidthM) || halfWidthM<=0 || !Number.isFinite(offsetM) || Math.abs(offsetM)>halfWidthM)
    throw Error("Wheel offset outside the pavement");
  const fraction=(1-offsetM/halfWidthM)/2;
  const point=(a:V3,b:V3):V3=>[
    a[0]+fraction*(b[0]-a[0]),a[1]+fraction*(b[1]-a[1]),a[2]+fraction*(b[2]-a[2]),
  ];
  const track:V3[]=[];
  const stride=2*(grid.columns-1);
  let index=0;
  for (const [a,b,c] of terrainFaces([proposed])) {
    const face=index++%stride;
    if (face===2*pavementColumn && !track.length) track.push(point(a,c));
    if (face===2*pavementColumn+1) track.push(point(b,c));
  }
  if (track.length<2) throw Error("No solid pavement rows");
  return track;
}
