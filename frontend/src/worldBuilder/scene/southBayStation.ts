import type { LayoutObject } from "../document/layoutDocument.ts";
import type { SouthBayPaintSection } from "../roads/southBayStreet.ts";

export interface DeckRow {
  /** Nominal distance along the surveyed road and across from its lane bundle. */
  station: number;
  left: number;
  right: number;
}

export function deckStations(item: LayoutObject, section: SouthBayPaintSection): DeckRow[] {
  const {points} = item.terrain!;
  const {width, sourceSize, centers, offsets, lanes, startStation, endStation} = section;
  const rows: DeckRow[] = [];
  let distance = 0;
  for (let i=0; i<offsets.length; i++) {
    const a=points[2*i], b=points[2*i+1];
    const dx=(b[0]-a[0])*sourceSize[0], dz=(b[2]-a[2])*sourceSize[2];
    const length=Math.hypot(dx,dz);
    if (i) {
      const c=points[2*i-2], d=points[2*i-1];
      distance+=Math.hypot((a[0]+b[0]-c[0]-d[0])*sourceSize[0],
        (a[2]+b[2]-c[2]-d[2])*sourceSize[2])/2;
    }
    // The freeway guide follows its outer lane. A widening outside shoulder
    // moves the geometric midpoint, but the cars still follow the original
    // axis. Project the very same guide onto the *source* cross-section.
    // Unrelated replacement grids can retain the ID with arbitrary widths.
    let left=-width/2, right=width/2;
    if (!lanes.backward && length>width*.5 && length<width*1.85 && Math.abs(length-width)>.001) {
      const offset=offsets[i];
      const guide=(dx*offset[0]*sourceSize[0]+dz*offset[2]*sourceSize[2])/length;
      const half=length/2, margin=Math.max(0,half-lanes.forward*3.65/2);
      const axis=Math.max(-margin,Math.min(margin,guide+(centers[0]+centers[centers.length-1])/2));
      left=-half-axis;
      right=half-axis;
    }
    rows.push({station:distance,left,right});
  }
  // Match both boundaries exactly so dash phase and slab joints survive
  // a sector unload or a scaled road edit.
  for(const row of rows)row.station=startStation+(endStation-startStation)*row.station/(distance||1);
  return rows;
}

export function cycleDeck(item:LayoutObject) {
  return item.id.startsWith("south-bay-coast-bike-") && item.piece==="terrain-grid" &&
    item.terrain?.surface==="firm" && item.terrain.columns===2;
}
