import { MAX_LAYOUT_OBJECTS, parseLayout, partTransform, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { SEA_ROAD, insideLine, outsideLine, pathCenter, roadEdge, seaWidth, slabOffset } from "../roads/underwaterSection.ts";
import { colliderBox } from "./excavation.ts";
import { isWaterRegion } from "./waterRegions.ts";

export type UnderwaterHighway = {
  id: string;
  /** Local Y-up road surface sockets on a straight, previously cleared alignment. */
  from: V3;
  to: V3;
  floorY: number;
};

const { pavement, cap, headroom, wall, cycleway } = SEA_ROAD;
const landing = 24, maxGrade = .05, portalDrop = 8, cover = 2;

// Flatten both ends of each ramp. The peak derivative of smoothstep is 1.5.
// Sampling on regular stations bounds grade without a sharp crest or dip.
function ramp(y: number, floor: number) {
  const drop = y - floor;
  if (drop < portalDrop + cover) throw Error("Leave enough depth to close the portal inland");
  const count = Math.ceil(1.5 * drop / (16 * maxGrade));
  const heights = Array.from({length:count + 1}, (_, i) => {
    const t = i / count;
    return y - drop * t * t * (3 - 2 * t);
  });
  const start = heights.findIndex(h => y - h >= portalDrop);
  return { run:count * 16, portal:landing + start * 16, heights };
}

type Extent = { id: string; start: number; end: number; low: number; high: number; water: boolean };

// Project authored and separately supplied regional clearance boxes into
// the straight route frame. Overestimate rotated bounds so a narrow pier
// between samples cannot disappear. No terrain or bridge is deleted here.
function clearance(items: readonly LayoutObject[], from: V3, angle: number, distance: number) {
  const c = Math.cos(angle), s = Math.sin(angle), result: Extent[] = [];
  for (const item of items) {
    const water = isWaterRegion(item);
    if (!water && !item.solid && item.piece !== "parking-bay") continue;
    function project(position: V3, size: V3, rise = 0) {
      const dx = position[0] - from[0], dz = position[2] - from[2];
      const a = item.yaw * Math.PI / 180 - angle;
      const u = Math.abs(Math.cos(a)), v = Math.abs(Math.sin(a));
      const x = c * dx - s * dz, z = s * dx + c * dz - slabOffset;
      const length = (u * size[0] + v * size[2]) / 2;
      const width = (v * size[0] + u * size[2]) / 2;
      if (Math.abs(z) > seaWidth / 2 + width || x + length <= .001 || x - length >= distance - .001) return;
      const half = (size[1] + Math.abs(rise)) / 2;
      result.push({id:item.id, start:x-length, end:x+length, low:position[1]-half, high:position[1]+half, water});
    }
    if (item.terrain) {
      // Terrain-grid coordinates can be centred below the object origin.
      // A conservative extent forces a terrain cut before approval.
      const [x,y,z] = item.position;
      const [w,h,d] = item.size;
      const bounds = [0,0,0];
      for (const p of item.terrain.points)
        for (let i=0;i<3;i++) bounds[i]=Math.max(bounds[i],Math.abs(p[i]));
      project([x,y,z],[2*w*bounds[0],2*h*bounds[1],2*d*bounds[2]]);
    } else if (water || !item.parts.length || item.piece === "parking-bay") {
      const [x, y, z] = item.position;
      project([x, y+item.size[1]/2, z], item.size);
    } else for (const part of item.parts) {
      if (part.solid === false) continue;
      const {position, size} = partTransform(item, part);
      project(position, size, (part.rise ?? 0) * item.size[1]);
    }
  }
  return result;
}

/** Return a source fragment for the current district's next build. Nothing
 * gets mounted, repinned or written into an existing release by this step.
 * Regional terrain cuts, support volumes and lane socket joins are inputs
 * to a full package build, never inferred from the scenery overlay alone. */
export function underwaterHighway(layout: WorldLayout, design: UnderwaterHighway,
  reservations: readonly LayoutObject[] = []) {
  if (layout.map_id !== "binational_practice" || layout.repeat !== false || layout.ground !== false)
    throw Error("Use the non-repeating San Diego–Baja source with explicit ground");
  const { from, to, floorY, id } = design;
  if (typeof id !== "string" || !/^[a-z0-9-]{1,40}$/.test(id) ||
    ![from,to].every(p => Array.isArray(p) && p.length === 3 &&
      p.every(v => Number.isFinite(v) && Math.abs(v) < 99000)) ||
    !Number.isFinite(floorY) || Math.abs(floorY) > 1000)
    throw Error("Provide a unique route ID, two finite sockets and a floor height");
  const prefix = SEA_ROAD.prefix + id + "-";
  if (layout.objects.some(o => o.id.startsWith(prefix))) throw Error("Highway ID is already in use");
  const dx = to[0] - from[0], dz = to[2] - from[2], length = Math.hypot(dx,dz);
  if (length < 2 * landing || Math.max(from[1],to[1]) - floorY > length * maxGrade)
    throw Error("Approach is too short for a 5% grade");
  const down = ramp(from[1],floorY), up = ramp(to[1],floorY);
  const start = landing + down.run, end = length - landing - up.run;
  if (end - start < 32) throw Error("Approaches leave too little length for a level bore");
  const portals = [down.portal, length - up.portal];
  const angle = -Math.atan2(dz,dx), yaw = angle * 180 / Math.PI;
  const point = (x: number, y: number, z = 0): V3 => [
    from[0] + (x*dx-z*dz)/length, y, from[2] + (x*dz+z*dx)/length,
  ];
  const bounds = clearance([...layout.objects,...reservations],from,angle,length);
  if (!bounds.some(b => b.water && b.start < end && b.end > start))
    throw Error("The bore must cross surveyed water");
  const stations: [number,number][] = [[0,from[1]]];
  down.heights.forEach((y,i) => stations.push([landing+i*16,y]));
  const count = Math.ceil((end-start) / 192);
  for (let i=1;i<count;i++) stations.push([start+(end-start)*i/count,floorY]);
  up.heights.reverse().forEach((y,i) => stations.push([end+i*16,y]));
  stations.push([length,to[1]]);
  const objects: LayoutObject[] = [], mouths: V3[] = [];
  const junction = .00001;
  for (let i=1;i<stations.length;i++) {
    const [a, ya] = stations[i-1], [b, yb] = stations[i];
    const low = Math.min(ya,yb), high = Math.max(ya,yb);
    const closed = a >= portals[0]-junction && b <= portals[1]+junction;
    if (portals.some(at => Math.abs(a-at)<junction)) mouths.push(point(a,ya));
    for (const r of bounds) {
      if (r.end <= a || r.start >= b) continue;
      if (r.water) {
        if (!closed || r.start < portals[0]+landing || r.end > portals[1]-landing ||
          high + headroom + cap + cover > r.high)
          throw Error("Keep both mouths inland and the full roof below water at " + r.id);
      } else if (r.low < high + headroom + cap && r.high > low - pavement) {
        throw Error("Highway conflicts with " + r.id);
      }
    }
    const mid = (a+b)/2, floor = (ya+yb)/2, run = b-a, dy = yb-ya;
    // Extend the two structural faces by centimetres at internal joints,
    // preserving the same grade for server contacts and underwater cameras.
    const extra = i > 1 && i < stations.length - 1 ? .06 : 0;
    const sizeY = pavement + headroom;
    const deck = colliderBox(prefix+"deck-"+i, "excavated-road", point(mid,floor-pavement,slabOffset),
      [run,sizeY,seaWidth],"#404851",yaw);
    deck.parts = [];
    function strip(z: number, width: number, bottom: number, height: number, color: string, solid = true,
      span = run, x = 0) {
      deck.parts.push({shape:"box",color,solid,
        size:[span/run,height/sizeY,width/seaWidth],
        position:[x/run,(pavement + bottom + height/2 + dy*x/run)/sizeY,(z-slabOffset)/seaWidth],
        ...(dy ? {rise:dy*span/run/sizeY} : {})});
    }
    // Coast reads the first solid box as the floor. The cycleway sits on
    // the same continuous slab, beyond its own unbroken concrete barrier.
    strip(slabOffset,seaWidth,-pavement,pavement,deck.color,true,run+extra);
    strip(0,SEA_ROAD.median,0,1.1,"#a9a69e");
    for (const side of [-1,1]) {
      strip(side*insideLine,.12,.008,.012,"#f6c14a",false);
      strip(side*outsideLine,.15,.008,.012,"#f7f7ef",false);
      const n = Math.ceil(run/12);
      for (let j=0;j<n;j++)
        strip(side*(insideLine+SEA_ROAD.lane),.13,.008,.012,"#f7f7ef",false,3,run*((j+.5)/n-.5));
    }
    strip(roadEdge+wall/2,wall,0,1.2,"#a9a69e");
    strip(pathCenter,cycleway,.008,.012,"#307c70",false);
    strip(pathCenter,.10,.021,.012,"#ebefde",false);
    const bank = a < portals[0] ? from[1] : to[1];
    const height = closed ? headroom : Math.min(headroom, Math.max(1.2,bank-low));
    for (const side of [-1,1]) {
      strip(slabOffset+side*(seaWidth-wall)/2,wall,0,height,"#879498");
      if (closed) for (const lane of [.5,1.5])
        strip(side*(insideLine+lane*SEA_ROAD.lane),.24,headroom-.09,.09,"#cbf6ff",false);
    }
    objects.push(deck);
    if (closed) {
      const roof = colliderBox(prefix+"cap-"+i,"excavated-tunnel-roof",point(mid,floor+headroom,slabOffset),
        [run+extra,cap,seaWidth],"#718491",yaw);
      if (dy) roof.parts[0].rise = dy*(run+extra)/run/cap;
      objects.push(roof);
    }
  }
  if (objects.length + layout.objects.length > MAX_LAYOUT_OBJECTS) throw Error("District exceeds the object budget");
  // Validate only the new pieces. A private room may bind its own housing
  // models during packaging, outside the public editor asset registry.
  parseLayout({format:layout.format,version:layout.version,map_id:layout.map_id,
    title:"Submerged highway",base:"overlay",repeat:false,ground:false,objects});
  return {objects, mouths, length};
}
