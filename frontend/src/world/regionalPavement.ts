import { alongStrand, strandCrossing, strandSlope } from "./strandAlignment.ts";
import { strandHighway } from "./strandHighway.ts";
import { rainbowBend } from "../worldBuilder/roads/strandJunctions.ts";
import { palmHeight, palmTurn, rampStripe } from "./palmFreeDrive.ts";
import { bayLaneProfiles } from "../worldBuilder/roads/bayLaneProfiles.ts";
import { BufferGeometry, Float32BufferAttribute } from "three";

type Layer = { layer: number; geometry: BufferGeometry };
type Span = { lo: number; hi: number; left: number; right: number };
type Band = Span & { spans: Span[]; overlap?: boolean };
type Rows = Map<number, Band[]>;

const height = (s: Span, u: number) => s.left + (s.right - s.left) * (u - s.lo) / (s.hi - s.lo);
const center = (s: Span) => (s.lo + s.hi) / 2;
const width = (s: Span) => s.hi - s.lo;

// Slice only the asphalt triangles. Keep gaps and stacked decks separate, even
// when a lower road runs directly beneath a bridge. Units are world metres.
export function sections(roads: Layer[], east: boolean): Rows {
  const cuts = new Map<number, Span[]>();
  for (const { geometry } of roads) {
    const p = geometry.getAttribute("position"), index = geometry.getIndex();
    if (!index) continue;
    const along = (i: number) => east ? p.getX(i) : p.getZ(i);
    const across = (i: number) => east ? p.getZ(i) : p.getX(i);
    for (let i = 0; i < index.count; i += 3) {
      let a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      if (along(a) > along(b)) [a, b] = [b, a];
      if (along(b) > along(c)) [b, c] = [c, b];
      if (along(a) > along(b)) [a, b] = [b, a];
      const start = along(a), end = along(c);
      if (!Number.isSafeInteger(Math.ceil(start)) || !Number.isSafeInteger(Math.ceil(end)) || end - start > 512 || start === end) continue;
      for (let row = Math.ceil(start); row < end; row++) {
        const j = row < along(b) ? a : b, k = j === a ? b : c;
        const f = (row - start) / (end - start), g = (row - along(j)) / (along(k) - along(j));
        const u = across(a) + (across(c) - across(a)) * f;
        const v = across(j) + (across(k) - across(j)) * g;
        const y = p.getY(a) + (p.getY(c) - p.getY(a)) * f;
        const h = p.getY(j) + (p.getY(k) - p.getY(j)) * g;
        if (Math.abs(u - v) < .0001 || Math.abs(y - h) > .5 * Math.abs(u - v)) continue;
        let line = cuts.get(row);
        if (!line) { line = []; cuts.set(row, line); }
        line.push(u < v ? { lo: u, hi: v, left: y, right: h } : { lo: v, hi: u, left: h, right: y });
      }
    }
  }
  const rows: Rows = new Map();
  for (const [row, spans] of cuts) {
    const bands: Band[] = [];
    for (const s of spans.sort((a, b) => a.lo - b.lo)) {
      const band = bands.find(b => s.lo <= b.hi + .025 && Math.abs(b.right - s.left) < .12);
      if (!band) {
        bands.push({ ...s, spans: [s] });
        continue;
      }
      // Triangles in a road strip share edges. A real overlap can be two
      // approaches meeting, so the outside width is no longer a lane count.
      if (Math.min(band.hi, s.hi) - s.lo > .15) band.overlap = true;
      if (s.hi > band.hi) {
        band.hi = s.hi;
        band.right = s.right;
        band.spans.push(s);
      }
    }
    rows.set(row, bands);
  }
  return rows;
}

function elevation(b: Band, u: number) {
  const s = b.spans.find(piece => piece.hi >= u) ?? b.spans[b.spans.length - 1];
  return height(s, Math.max(s.lo, Math.min(s.hi, u)));
}

// Suppress small grade disagreements on the rendered dirt only. Keep a narrow
// apron for triangles crossing the road edge. Never lower a hill onto another
// level, raise ground into an underpass, or move the driving surface.
function seatGround(ground: BufferGeometry, rows: Rows) {
  const p = ground.getAttribute("position");
  let changed = false;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (!Number.isSafeInteger(Math.ceil(z))) continue;
    let next = y;
    for (let r = Math.ceil(z - 1.2); r <= z + 1.2; r++) {
      const bands = rows.get(r);
      if (!bands) continue;
      for (const b of bands) {
        if (x < b.lo - 1.2 || x > b.hi + 1.2) continue;
        const road = elevation(b, x);
        if (Math.abs(y - road) < .85) next = Math.min(next, road - .06);
      }
    }
    if (next < y) { p.setY(i, next); changed = true; }
  }
  if (changed) {
    p.needsUpdate = true;
    ground.computeVertexNormals();
    ground.computeBoundingSphere();
  }
}

function sameLevelOverlap(a: Band, b: Band) {
  const lo = Math.max(a.lo, b.lo), hi = Math.min(a.hi, b.hi);
  if (lo > hi) return false;
  const u = (lo + hi) / 2;
  return Math.abs(elevation(a, u) - elevation(b, u)) < .85;
}

// Correct each local width for the angle of travel. A constant-width bend
// gets a wider cross section as it turns across the sample grid.
function roadWidth(a: Band, b: Band, distance: number) {
  return (width(a) + width(b)) / (2 * Math.hypot(1, (center(b) - center(a)) / distance));
}

// Approximate search windows only, centred on the I-5 Palm control
// (-117.08720, 32.58336) and west SR-54 control (-117.10401, 32.65065)
// in sanDiegoFreeways.json. Convert as in regionalRelief, in 1:1 metres.
// These windows restrict estimates. They never position or create a road.
function interchange(x: number, z: number) {
  if (Math.abs(x - 7092) < 640 && Math.abs(z - 14712) < 640) return "palm";
  if (Math.abs(x - 5521) < 800 && Math.abs(z - 7252) < 800) return "sweetwater";
  return null;
}

const i5Cuts = [[5254,6470], [6684,10849], [7092,14712]];

function corridorSlope(cuts: number[][], x: number, z: number) {
  for (let i = 1; i < cuts.length; i++) {
    const [ax, az] = cuts[i - 1], [bx, bz] = cuts[i];
    if (z < az || z > bz) continue;
    const slope = (bx - ax) / (bz - az);
    if (Math.abs(x - ax - slope * (z - az)) <= 160) return slope;
  }
  return null;
}

export function onStrand(x: number, z: number) {
  return strandSlope(x,z) !== null;
}

// Native d9d4cc50 also has a narrower, 17.4 m Strand. Keep the same
// four lane centres and median on either section. This is a fit test,
// independent of whether the measured surface belongs to the Strand.
export function strandShoulder(widthMetres: number): number | null {
  if (Math.abs(widthMetres - 17.4) <= .2) return 1.6;
  const { width, shoulder } = bayLaneProfiles.strand;
  return Math.abs(widthMetres - width) <= .08 ? shoulder : null;
}

function paintSite(x: number, z: number, east: boolean, slope: number): keyof typeof profiles | "strand" | "main" | "coronado" | "uncertain" | null {
  // Restrict the shared deck to the submerged middle of the bay (see
  // regional-relief.test.mjs). Both dry landings and ramps are excluded.
  if (x >= 40 && x <= 1160 && z >= 2490 && z <= 3020) {
    // The mainland approach turns through 45 degrees. On the steep
    // northeast leg a Z cut runs from the island side to the mainland
    // side in the same order as an X cut across the flatter leg.
    const diagonal = slope < -.65 && Math.abs(x + .82 * (z - 2791) - 1006) < 45;
    return diagonal || (east && Math.abs(slope) <= .8) ? "coronado" : "uncertain";
  }
  const junction = interchange(x, z);
  if (junction) return junction;
  if (strandCrossing(x,z)) return "uncertain";
  const strand = strandSlope(x,z);
  if (strand !== null && alongStrand(strand,east,slope)) return "strand";
  const i5 = corridorSlope(i5Cuts, x, z);
  if (!east && i5 !== null && Math.abs(slope - i5) < .4) return z > i5Cuts[1][1] ? "link" : "main";
  return null;
}

const { i5Link, palmNorthFlyover, i5Through, i5Auxiliary, i5Taper, sr54Through, sr54Feed, sr54Taper } = bayLaneProfiles;
const profiles = {
  palm: [palmNorthFlyover, i5Link],
  link: [i5Link],
  sweetwater: [i5Through, i5Auxiliary, i5Taper, sr54Through, sr54Feed, sr54Taper],
};

// A 17.9 m cut can hold either three or four through lanes. Look for
// the actual longitudinal mesh cuts at BOTH shoulders and every divider
// through the whole sample, including above and below the current row.
// A single transverse slice can mistake a triangle diagonal for a seam.
function matchedDividers(site: keyof typeof profiles, bands: Band[], factor: number) {
  const first = bands[0];
  const w = width(first) / factor;
  let match: number[] | undefined;
  for (const spec of profiles[site]) {
    if (spec.shoulder !== null && Math.abs(w - spec.width) > .08) continue;
    const span = spec.forward * spec.laneWidth;
    for (const start of first.spans) {
      const offset = (start.hi - first.lo) / factor;
      const right = w - offset - span;
      if (Math.min(offset, right) < .15 || Math.max(offset, right) > 5.5) continue;
      if (spec.shoulder !== null && Math.abs(offset - spec.shoulder) > .04) continue;
      const cuts = Array.from({length: spec.forward + 1}, (_, i) => offset + i * spec.laneWidth);
      if (!bands.every(b => !b.overlap && Math.abs(width(b) / factor - w) < .08 &&
        cuts.every(c => b.spans.some(s => Math.abs((s.hi - b.lo) / factor - c) < .035)))) continue;
      const interior = cuts.slice(1, -1);
      if (match && (match.length !== interior.length || match.some((c, i) => Math.abs(c - interior[i]) > .035))) return [];
      match = interior;
    }
  }
  return match ?? [];
}

// Verified high channel only. The raster edges of the installed bridge
// jump laterally at grid boundaries. Use a smooth guide fitted to the
// 521 measured one-metre cuts. Never widen the deck or modify collision.
// Reject missing pavement and clip every stripe independently to its band.
function paintHighChannel(rows: Rows, covered: WeakSet<Band>, white: number[], yellow: number[]) {
  const profile = bayLaneProfiles.coronado;
  const north = -profile.width/2 + profile.curbMargin;
  const divider = north + profile.backward * profile.laneWidth;
  const cross = (z: number) => {
    const t = z - 2760;
    const x = 1032.204 - .824424*t + .0000175144*t*t;
    const scale = Math.hypot(1,.824424 - .0000350288*t);
    const band = rows.get(z)?.find(s => !covered.has(s) && s.lo < x && s.hi > x &&
      Math.abs(center(s)-x) < 4.5 && width(s)/scale > 12 && width(s)/scale < 21.5 &&
      Math.min(s.left,s.right) > 59 && Math.max(s.left,s.right) < 78);
    return band && {x,scale,band};
  };
  for (const z of rows.keys()) {
    if (z < 2500 || z >= 3020) continue;
    const a = cross(z), b = cross(z+1);
    if (!a || !b || Math.abs(elevation(a.band,a.x)-elevation(b.band,b.x)) > .22) continue;
    const stripe = (out: number[], offset: number) => {
      const left = a.x + a.scale*(offset-.075), right = a.x + a.scale*(offset+.075);
      const lo = b.x + b.scale*(offset-.075), hi = b.x + b.scale*(offset+.075);
      if (left < a.band.lo || right > a.band.hi || lo < b.band.lo || hi > b.band.hi) return;
      const l = [left,elevation(a.band,left)+.025,z], r = [right,elevation(a.band,right)+.025,z];
      const u = [lo,elevation(b.band,lo)+.025,z+1], v = [hi,elevation(b.band,hi)+.025,z+1];
      out.push(...l,...u,...r,...r,...u,...v);
    };
    for (const sign of [-1,1]) {
      stripe(white,sign*(north+.09));
      stripe(yellow,divider+sign*.1);
    }
    if (z%10 < 3) for (let i=1; i<profile.forward+profile.backward; i++) {
      if (i !== profile.backward) stripe(white,north+i*profile.laneWidth);
    }
  }
}

function paintRuns(rows: Rows, east: boolean, white: number[], yellow: number[], markings: Rows, coastal: boolean, exit5a: boolean, crossing:boolean, rainbow:boolean) {
  function nearby(row: number, a: Band, reach: number) {
    return rows.get(row)?.find(b => Math.abs(center(a) - center(b)) <= reach &&
      Math.abs(width(a) - width(b)) <= 1.4 && Math.abs(a.left - b.left) < reach * .38);
  }
  // A sector can contain several parallel ramps and stacked decks. Respect
  // painted lane groups independently and pad along the same road to cover
  // gaps in dashed lines. Never let one marked approach hide a whole sector.
  const covered = new WeakSet<Band>();
  for (const [r, paint] of markings) for (const a of rows.get(r) ?? []) {
    if (!paint.some(mark => sameLevelOverlap(a, mark))) continue;
    covered.add(a);
    for (const direction of [-1, 1]) {
      let last = a;
      for (let i = 1; i <= 6; i++) {
        const row=r+direction*i;
        let adjacent=nearby(row,last,1.7);
        if(!adjacent && coastal && !east) {
          const highway=strandHighway(center(last),row-direction);
          if(highway)adjacent=rows.get(row)?.find(s=>
            Math.abs(center(s)-center(last)-direction*highway.nearest.slope)<1.1 &&
            Math.abs(width(s)-width(last))<1.2 && Math.abs(s.left-last.left)<.5);
        }
        if (!adjacent) break;
        covered.add(adjacent);
        last = adjacent;
      }
    }
  }
  // Separate graded approaches can coincide without touching in the mesh.
  // Ignore a second deck overhead, but keep the conflict area of a junction
  // clear on both approaches. Leave authored paint unchanged.
  for (const bands of rows.values()) for (const a of bands) {
    if (a.overlap || bands.some(b => a !== b && sameLevelOverlap(a, b))) covered.add(a);
  }

  if (coastal && !east) paintHighChannel(rows, covered, white, yellow);
  const laneWidths = new WeakMap<Band, number>();
  for (const [r, bands] of [...rows].sort(([a], [b]) => a - b)) for (const a of bands) {
    if (covered.has(a)) continue;
    const x = east ? r : center(a), z = east ? center(a) : r;
    const highway=coastal?strandHighway(x,z):null;
    // Use one set of Z cuts through the entire highway bend. Searching
    // along its tangent handles the local curve beyond 45 degrees.
    function adjacent(step:number,band:Band,reach:number) {
      const local=nearby(r+step,band,reach);
      if(local || !highway || east)return local;
      const predicted=center(a)+step*highway.nearest.slope;
      return rows.get(r+step)?.find(s=>Math.abs(center(s)-predicted)<1.6+.4*Math.abs(step) &&
        Math.abs(width(a)-width(s))<1.4+.25*Math.abs(step) && Math.abs(a.left-s.left)<1);
    }
    const b = adjacent(1, a, 1.7);
    if (!b || covered.has(b)) continue;
    // Prefer cross sections perpendicular to travel. Do not draw through a
    // widening junction, across a short end cap or over a disconnected span.
    const prior = adjacent(-3,a,4), after = adjacent(4,b,4);
    if (!prior && !after) continue;
    const slope = (center(after ?? b) - center(prior ?? a)) / (1 + (prior ? 3 : 0) + (after ? 3 : 0));
    const alongHighway=highway && alongStrand(highway.nearest.slope,east,slope);
    const wrongAxis=east?Math.abs(slope)>=1:Math.abs(slope)>1;
    if (alongHighway ? east : wrongAxis) continue;
    // Measuring between the same two rows as the width avoids shifting a
    // lane into the shoulder on curves with rapidly changing tangents.
    const factor=Math.hypot(1,alongHighway?center(b)-center(a):slope);
    const w=(width(a)+width(b))/(2*factor);
    if (crossing && east && x>7034 && x<7056 && Math.abs(a.hi-14105.387)<1) continue;
    if (crossing && x>=6515.635 && x<=6935.635 && z>=14645.387 && z<=14705.387) continue;
    if (exit5a && ((z >= 14090 && z <= 14649 && Math.abs(x-rampStripe(z,0)[0]) < 6) ||
        (x >= 6760 && x <= 6936 && Math.abs(z-14656.4) < 6))) continue;
    // The high diagonal span is handled once on Z cuts, including at
    // clipped edges where taking the transverse heading flips the median.
    if (coastal && z >= 2500 && z < 3020 && Math.min(a.left,a.right) > 59 &&
        Math.abs(x + .82*(z-2791) - 1007) < 25) continue;
    const palmStreet = coastal && east && x > 4300 && x < 6450 && Math.abs(z - 14660) < 65 &&
      Math.abs(slope) < .15 && Math.abs(w - 35.2) <= .2;
    if (w < 3.3 || (w > 34 && !palmStreet) || Math.abs(width(a)-width(b))>.65*(alongHighway?factor:1)) continue;
    // Count the continuous run on both sides. Demand more length for a
    // wide freeway so a broad plaza or the end of a road is not striped.
    const extent = alongHighway ? 8 : Math.ceil(width(a) * (w > 26 ? 1.8 : 1.02));
    let run = 1;
    for (const direction of [-1, 1]) {
      let last = direction === -1 ? a : b;
      for (let i = 1; run < extent; i++) {
        const row = (direction === -1 ? r : r + 1) + direction * i;
        const next = alongHighway ? rows.get(row)?.find(s=>!s.overlap &&
          Math.abs(center(s)-center(last)-direction*slope)<1 &&
          Math.abs(width(s)-width(last))<.65*factor && Math.abs(s.left-last.left)<.5) : nearby(row,last,1.7);
        if (!next || Math.abs(width(next)-width(a))>(alongHighway?2*factor:2)) break;
        run++;
        last = next;
      }
    }
    if (run < extent) continue;
    let startScale=factor,endScale=factor;
    const stripe = (out: number[], fraction: number, offset: number, from=0, to=1) => {
      const point = (s: Band, row: number, side: number) => {
        const u = s.lo + fraction * width(s) + (offset + side * .075) * (s===a?startScale:endScale);
        const y = elevation(s, u) + .025;
        return east ? [row, y, u] : [u, y, row];
      };
      const startL=point(a,r,-1),startH=point(a,r,1),endL=point(b,r+1,-1),endH=point(b,r+1,1);
      const mix=(p:number[],q:number[],t:number)=>t===0?p:t===1?q:p.map((n,k)=>n+(q[k]-n)*t);
      const l=mix(startL,endL,from),h=mix(startH,endH,from);
      const nextL=mix(startL,endL,to),nextH=mix(startH,endH,to);
      if (east) out.push(...l, ...h, ...nextL, ...h, ...nextH, ...nextL);
      else out.push(...l, ...nextL, ...h, ...h, ...nextL, ...nextH);
    };
    const phase = ((r % 10) + 10) % 10;
    // Retain only the two locally measured end cuts from the installed
    // frame. A sector-wide radius also catches streets beside the bend.
    const withinStrandEnd = coastal && !east && Math.abs(slope)<.5 &&
      (Math.hypot(x+372, z-4812)<45 || Math.hypot(x-4040, z-14645)<45);
    const site = coastal && (alongHighway || (withinStrandEnd && strandShoulder(w) !== null) ? "strand" : paintSite(x, z, east, slope));
    // The signed extension owns markings inside both skew junctions and
    // through their taper. Do not infer another centreline underneath.
    if(rainbow && x>=3880 && x<4216 && z>=14318 && z<=14633 &&
        Math.abs(elevation(a,center(a))-(4.45+.0055*(z-14398)))<.65) {
      const u=rainbowBend.station(x,z);
      if((u>=-88 && u<=74 && Math.abs(rainbowBend.offset(x,z))<=13) ||
        (x>=4002 && Math.abs(z-14578-.59*(x-4184))<36) ||
        (Math.abs(x-4183.635)<6.5 && z>=14520)) continue;
    }
    // The authored branch supplies its own traffic-side edge all the way
    // through the shoulder transition. Leave its cycle crossings clear.
    const bikeEdge = rainbow && site==="strand" && x>=3970 && x<=4216 && z>=14390 && z<=14601;

    // The installed d9d4cc50 cuts differ from the builder profiles.
    // Require eight clear, constant-width rows on this same level. Reject
    // changing edges, intersections, and breaks in the measured pavement.
    const steady = (start: Band) => {
      for (let d = -3; d <= 4; d++) {
        if (!rows.get(r+d)?.some(s => !covered.has(s) &&
          Math.abs(center(s) - center(start) - d * slope) < .14 &&
          Math.abs(width(s) - width(start)) < .12 &&
          Math.abs(s.left - start.left) < .6 && Math.abs(s.right - start.right) < .6)) return false;
      }
      return true;
    };
    if(alongHighway && highway) {
      // Where the pavement separates, each carriageway gets an inside
      // yellow line and two lanes. Require both matching road surfaces,
      // including 8 m of continuous width and median on the native mesh.
      const splitWidth=(band:Band)=>width(band)/factor>=8.1 && width(band)/factor<=11.8;
      const peers=splitWidth(a)?bands.filter(s=>{
        if(s===a || covered.has(s) || !splitWidth(s) || Math.abs(a.left-s.left)>=1 ||
          Math.abs(width(s)-width(a))>=1.3*factor) return false;
        const gap=Math.max(s.lo-a.hi,a.lo-s.hi)/factor;
        const west=Math.min(center(a),center(s)),east=Math.max(center(a),center(s));
        const left=west===center(a)?highway:strandHighway(west,z);
        const right=east===center(a)?highway:strandHighway(east,z);
        return gap>=.65 && gap<65 && left && right &&
          Math.abs(left.south.offset)<9 && Math.abs(right.north.offset)<9;
      }):[];
      const peer=peers.length===1?peers[0]:undefined;
      const divided=peer && [-3,1,4].every(d=>rows.get(r+d)?.some(s=>!covered.has(s) &&
        Math.abs(center(s)-center(peer)-d*slope)<1 && Math.abs(width(s)-width(peer))<.6*factor));
      const shoulder=strandShoulder(w),inner=bayLaneProfiles.strand.median/2;
      if(divided || shoulder!==null) {
        if((prior && covered.has(prior)) || (after && covered.has(after)))continue;
        const {laneWidth,median}=bayLaneProfiles.strand;
        if(shoulder!==null) {
          // A shared edge between metre rows needs one projection even
          // when the tangent changes. Both adjacent stripes use this
          // row's measured cross-section and the same pavement width.
          const fullWidth=4*laneWidth+median+2*shoulder;
          startScale=width(a)/fullWidth;
          endScale=width(b)/fullWidth;
        } else {
          const previous=adjacent(-1,a,1.7),next=adjacent(2,b,1.7);
          if(previous)startScale=Math.hypot(1,(center(b)-center(previous))/2);
          if(next)endScale=Math.hypot(1,(center(next)-center(a))/2);
        }
        const route=divided && center(a)>center(peer)?"north":"south";
        const trace=highway[route];
        // Stripe and gap lengths follow travel distance rather than local
        // Z metres, so they stay the same length on an oblique road.
        const nextTrace=strandHighway(center(b),r+1);
        if(!nextTrace)continue;
        const phase=trace.distance%12.2,step=nextTrace[route].distance-trace.distance;
        const dash=(offset:number)=>{
          if(phase<3.05)stripe(white,.5,offset,0,Math.min(1,(3.05-phase)/step));
          if(phase+step>12.2)stripe(white,.5,offset,(12.2-phase)/step,1);
        };
        if(divided) {
          const medianSide=Math.sign(center(peer)-center(a));
          stripe(yellow,.5,medianSide*laneWidth);
          stripe(white,.5,-medianSide*laneWidth);
          dash(0);
        } else for(const side of [-1,1]) {
          stripe(yellow,.5,side*(inner+.1));
          stripe(white,.5,side*(inner+2*laneWidth-.09));
          dash(side*(inner+laneWidth));
        }
        continue;
      }
    }
    if (palmStreet) {
      if (steady(a)) {
        // Reserve 4.8 m at the centre, then three 3.6 m traffic lanes,
        // a 0.8 m buffer, a 2 m cycle lane and 1.6 m outside each way.
        for (const side of [-1, 1]) {
          stripe(yellow, .5, side * 2.4);
          if (phase < 3) {
            stripe(white, .5, side * 6);
            stripe(white, .5, side * 9.6);
          }
          for (const edge of [13.2, 14, 16]) stripe(white, .5, side * edge);
        }
      }
      continue;
    }

    // Restrict the measured four-lane pattern to aligned I-5 mainline
    // cuts. Neither the wider Sweetwater merge nor the narrow parallel
    // connectors inherit the through section.
    const freewaySlope = coastal && !east ? corridorSlope(i5Cuts, x, z) : null;
    if (freewaySlope !== null && z <= 11010 && Math.abs(slope - freewaySlope) < .36 &&
        Math.abs(w - 15.6) <= .2 && steady(a)) {
      const opposite = bands.filter(s => s !== a && Math.abs(s.left - a.left) < 1.6 &&
        Math.abs(width(s) / factor - 15.6) <= .2 &&
        Math.abs(Math.abs(center(s) - x) / factor - 27.2) < 2 && steady(s));
      let inside = opposite.length === 1 ? Math.sign(center(opposite[0]) - x) : 0;
      // The opposite half can be in another sector. Only extrapolate
      // the two measured centres locally, with a matching heading.
      const dz = z - 10849;
      if (!opposite.length && Math.abs(dz) < 100 && Math.abs(slope - .265) < .1) {
        const station = x - dz * .265;
        if (Math.abs(station - 6666.07) < 5) inside = 1;
        if (Math.abs(station - 6694.25) < 5) inside = -1;
      }
      for (const side of [-1, 1]) stripe(side === inside ? yellow : white, .5, side * 7.2);
      if (phase < 3) for (const cut of [-3.6, 0, 3.6]) stripe(white, .5, cut);
      continue;
    }
    if (site === "strand" || site === "main" || site === "coronado") {
      const spec = site === "main" ? i5Through : bayLaneProfiles[site];
      const verge = site === "strand" ? strandShoulder(w) : null;
      // The installed oblique bridge has up to 0.8 m of extra deck per
      // side. Keep its five lane centres fixed. Exclude partial raster
      // cuts, sudden changes in width and same-level intersections.
      const wideDeck = site === "coronado" && slope < -.65 &&
        Math.abs(x + .82 * (z - 2791) - 1006) < 45 &&
        w >= spec.width - .08 && w <= spec.width + 1.6;
      // Demand aligned pavement of the registered width across eight
      // consecutive cuts. A merge, taper, other deck or end cap breaks it.
      const aligned = (start: Band) => {
        let count = 0;
        for (const direction of [1, -1]) {
          for (let d = direction === 1 ? 0 : -1; count < 8; d += direction) {
            const sample = rows.get(r + d)?.find(s =>
              !s.overlap && (site !== "coronado" || (!covered.has(s) && Math.min(s.left, s.right) >= 10)) &&
              Math.abs(center(s) - center(start) - d * slope) < .12 &&
              Math.abs(s.left - start.left) < .75 &&
              (site === "strand" ? verge !== null && strandShoulder(width(s) / factor) === verge &&
                Math.abs(width(s) - width(start)) < .12 : Math.abs(width(s) / factor - spec.width) < .08));
            if (!sample) {
              if (d === 0 || d === 1) return false;
              break;
            }
            count++;
          }
        }
        return count >= 8;
      };
      if (aligned(a) || (wideDeck && Math.min(a.left, a.right) >= 10 && steady(a))) {
        if (site === "coronado") {
          // 9559a36d, coronado-bridge-geographic-fit.md. With X east
          // and Z south the two island-bound lanes are on the low-Z
          // side. Keep the reversible middle lane mainland-bound.
          const { width, laneWidth, curbMargin, backward, forward } = bayLaneProfiles.coronado;
          const north = curbMargin - width / 2;
          const divider = north + backward * laneWidth;
          for (const sign of [-1, 1]) {
            stripe(white, .5, sign * (north + .09));
            stripe(yellow, .5, divider + sign * .1);
          }
          if (phase < 3) for (let i = 1; i < backward + forward; i++) {
            if (i !== backward) stripe(white, .5, north + i * laneWidth);
          }
          continue;
        }
        if (site === "strand") {
          // One shared deck. The separate bike path is outside the pavement.
          const { median, laneWidth } = bayLaneProfiles.strand;
          for (const sign of [-1, 1]) {
            if (!bikeEdge || sign !== (east ? -1 : 1))
              stripe(white, .5, sign * (median / 2 + 2 * laneWidth - .09));
            stripe(yellow, .5, sign * (median / 2 + .1));
            if (phase < 3) stripe(white, .5, sign * (median / 2 + laneWidth));
          }
          continue;
        }
        // Mainline only. The opposing half establishes the median side.
        // Never infer that side from a single ramp or the Palm link.
        const pair = bands.filter(s => s !== a && Math.abs(s.left - a.left) < .9 &&
          Math.abs(center(s) - center(a)) / factor > spec.width &&
          Math.abs(center(s) - center(a)) / factor < spec.width + 12 && aligned(s));
        if (pair.length === 1) {
          const inside = Math.sign(center(pair[0]) - center(a));
          const boundary = spec.width / 2 - spec.shoulder - .09;
          stripe(yellow, .5, inside * boundary);
          stripe(white, .5, -inside * boundary);
          if (phase < 3) for (let i = 1; i < spec.forward; i++) {
            stripe(white, .5, (i - spec.forward / 2) * spec.laneWidth);
          }
          continue;
        }
      }
    }
    if (!bikeEdge || !east) stripe(white, 0, .26);
    if (!bikeEdge || east) stripe(white, 1, -.26);
    // Keep the shoulders on a taper, but don't fan out guessed dividers
    // across it. Carry one width through small mesh fluctuations so a few
    // centimetres of drift cannot change the lane count mid-dash.
    const approach = prior ? roadWidth(prior, a, 3) : w;
    const departure = after ? roadWidth(b, after, 3) : w;
    if (Math.max(w, approach, departure) - Math.min(w, approach, departure) > .18) continue;

    if (site) {
      // Keep tapered or ambiguous ramps clear of guessed double yellows
      // and guessed lane counts. Native paint always wins via covered.
      if (site !== "strand" && site !== "main" && site !== "coronado" && site !== "uncertain" && phase < 3 && prior && after) {
        for (const cut of matchedDividers(site, [a, b, prior, after], factor)) stripe(white, 0, cut);
      }
      continue;
    }
    const previous = laneWidths.get(a) ?? w;
    const continuingDash = phase > 0 && phase < 3;
    const stable = continuingDash || Math.abs(previous - w) <= .4 ? previous : w;
    laneWidths.set(b, stable);
    if (stable >= 5.8 && stable <= 10.5) {
      stripe(yellow, .5, -.13);
      stripe(yellow, .5, .13);
    } else if (stable > 10.5 && phase < 3) {
      const lanes = Math.max(2, Math.round((stable - 1.6) / 3.6));
      for (let lane = 1; lane < lanes; lane++) stripe(white, lane / lanes, 0);
    }
  }
}

// Called once per decoded sector, never on a driving frame. Both renderers
// consume the same palette (1 ground, 2 asphalt, 3 white, 4 yellow).
// Sample actual spans at both sides of each stripe. Never bridge a gap
// or project onto an unrelated level. The paths are the same two 3.65 m
// lanes used by both live BRZ checks.
function paintExit(north: Rows, west: Rows, white: number[], yellow: number[]) {
  function stripe(rows: Rows, east: boolean, row: number, a: number, b: number, y: number, out: number[]) {
    const point = (r: number, u: number) => {
      const band = rows.get(r)?.find(s => s.lo <= u && u <= s.hi && Math.abs(elevation(s, u)-y) < 1.2);
      if (!band) return;
      const h = elevation(band, u) + .025;
      return east ? [r, h, u] : [u, h, r];
    };
    const l = point(row, a-.075), h = point(row, a+.075);
    const m = point(row+1, b-.075), n = point(row+1, b+.075);
    if (l && h && m && n) out.push(...l, ...m, ...h, ...h, ...m, ...n);
  }
  for (const z of north.keys()) {
    if (z < 14090 || z > 14651) continue;
    for (const offset of [-3.65, 0, 3.65]) {
      if (offset && (z < 14175 || z >= 14642)) continue;
      if (!offset && z >= 14641 && z < 14650) continue;
      if (!offset && (z < 14643 ? z % 10 >= 3 : z % 3 !== 0)) continue;
      const at = (r: number) => r < palmTurn.z ? rampStripe(r, offset)[0] :
        palmTurn.x + Math.sqrt(palmTurn.radius**2 - (r-palmTurn.z)**2);
      stripe(north, false, z, at(z), at(z+1), rampStripe(z, 0)[1], offset > 0 ? yellow : white);
    }
  }
  for (const x of west.keys()) {
    if (x < 6760 || x > 6927 || (x <= palmTurn.x ? x % 10 >= 3 : x % 3 !== 0)) continue;
    const at = (r: number) => r <= palmTurn.x ? palmTurn.z+palmTurn.radius : palmTurn.z + Math.sqrt(palmTurn.radius**2 - (r-palmTurn.x)**2);
    const y = palmHeight(x);
    stripe(west, true, x, at(x), at(x+1), y, white);
  }
}

export function finishPavement(layers: Layer[], coastal = false, exit5a = false, crossing = false, rainbow = false) {
  const roads = layers.filter(l => l.layer === 2);
  if (!roads.length) return layers;
  const north = sections(roads, false);
  for (const { layer, geometry } of layers) if (layer === 1) seatGround(geometry, north);
  const paint = layers.filter(l => l.layer === 3 || l.layer === 4);
  // Decoded paint is indexed. Already composed estimates are triangle lists.
  if (paint.some(l => !l.geometry.getIndex())) return layers;
  const white: number[] = [], yellow: number[] = [];
  const east = sections(roads, true);
  paintRuns(north, false, white, yellow, sections(paint, false), coastal, exit5a, crossing, rainbow);
  paintRuns(east, true, white, yellow, sections(paint, true), coastal, exit5a, crossing, rainbow);
  if (exit5a) paintExit(north, east, white, yellow);
  for (const [i, vertices] of [white, yellow].entries()) {
    if (!vertices.length) continue;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    layers.push({ layer: i + 3, geometry });
  }
  return layers;
}
