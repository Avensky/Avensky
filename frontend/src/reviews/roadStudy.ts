import type { V3 } from "../worldBuilder/document/layoutDocument.ts";
import { buildBaySector, type BaySection } from "../worldBuilder/roads/baySector.ts";
import { bayLaneProfiles } from "../worldBuilder/roads/bayLaneProfiles.ts";
import { prepareRoad } from "../world/regionalRoadPreparation.ts";
import { drawStudy, type Face } from "./studyRaster.ts";

// These are repeatable test bends in local metres. No room IDs, signed-in
// map data or player locations. Only the cross sections are reviewed inputs.
// Earth, grades, props, the example lower freeway and fixtures are synthetic.
const profiles = {
  i5: "i5Through", palm: "palmNorthFlyover", strand: "strand", coronado: "coronado",
} as const;
const source = "Synthetic road study";
const interval = 8;

function offset([x, y, z]: V3, dx: number, dy: number, dz: number): V3 {
  return [x + dx, y + dy, z + dz];
}

function between(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t, a[2] + (b[2]-a[2])*t];
}

function fixture(site: string) {
  if (!Object.hasOwn(profiles, site)) throw Error("Unknown road study.");
  const profile = profiles[site as keyof typeof profiles];
  const palm = site === "palm", bridge = site === "coronado";
  const strand = site === "strand", freeway = site === "i5";
  const spec = bayLaneProfiles[profile];
  const freewayOffset = bayLaneProfiles.i5Through.width / 2 + .8;
  const lead = freeway ? freewayOffset : 0;
  const width = spec.width ?? (spec.forward * spec.laneWidth + .85 + 2.25);
  const guide: V3[] = [];
  for (let i = 45; i >= -45; i--) {
    const z = i * interval;
    if (palm) {
      // Ease into straight, supported banks at the ends of the bend.
      const d = Math.min(Math.abs(z), 80);
      const x = -(d*d / 2 + (Math.abs(z) - d)*d) / 110;
      guide.push([x, .16 + 4.9*(1 + Math.cos(Math.PI * Math.min(1, Math.abs(z)/300))), z]);
    } else if (bridge) {
      guide.push([-z*z / 890, 24 + 4.8 * Math.cos(z/99), z]);
    } else {
      guide.push([lead, (strand ? .8 : 2.3) + (strand ? .65 : 2.2) * Math.cos(z/60), z]);
    }
  }
  const grades = guide.slice(1).map(([x,y,z], i) =>
    100 * (y-guide[i][1]) / Math.hypot(x-guide[i][0], z-guide[i][2]));
  const info = {
    laneCount: (spec.forward + spec.backward) * (freeway ? 2 : 1),
    gradeMin: Math.min(...grades), gradeMax: Math.max(...grades),
    length: guide.slice(1).reduce((s, [x,,z], i) => s + Math.hypot(x-guide[i][0], z-guide[i][2]), 0),
  };
  return { profile, guide, palm, bridge, strand, freeway, lead, width, freewayOffset, info };
}

export function studyInfo(site: string) {
  return fixture(site).info;
}

function scene(site: string) {
  const { profile, guide, palm, bridge, strand, freeway, lead, width, freewayOffset } = fixture(site);
  const faces: Face[] = [];
  const lane: V3[] = [];

  function quad(a: V3, b: V3, c: V3, d: V3, color: number) {
    faces.push([a,b,c,color], [c,d,a,color]);
  }
  function block(p: V3, w: number, h: number, d: number, light: number, shadow: number) {
    const a = offset(p,-w/2,0,-d/2), b = offset(p,w/2,0,-d/2);
    const c = offset(p,w/2,0,d/2), e = offset(p,-w/2,0,d/2);
    const top = (v: V3) => offset(v,0,h,0);
    quad(a,b,top(b),top(a),light);
    quad(b,c,top(c),top(b),shadow);
    quad(c,e,top(e),top(c),light);
    quad(e,a,top(a),top(e),shadow);
    quad(top(a),top(b),top(c),top(e),light);
  }

  // Each ground mesh is compiled with the road it supports. Palm has
  // independent banks with a genuine gap for the lower crossing.
  function ground(rows: V3[][]) {
    const positions: number[] = [], indices: number[] = [];
    for (const row of rows) {
      const start = positions.length / 3;
      row.forEach((p, i) => {
        positions.push(...p);
        const a = start+i, b = a-row.length;
        if (start && i) indices.push(a-1,b-1,b, b,a,a-1);
      });
    }
    return { positions, indices };
  }
  function build(parts: BaySection[], rows: V3[][], soil: number, follow = true) {
    const sector = buildBaySector(parts, ground(rows));
    const layers = prepareRoad({ id: 1, surface: sector.surface, paint: sector.paint });
    try {
      const palette = [0, soil, 0x434c56, 0xfffcee, 0xffbb32];
      if (![2,3,4].every(id => layers.some(part => part.layer === id))) throw Error("Missing road or paint.");
      for (const { layer, geometry } of layers) {
        const index = geometry.getIndex();
        if (!index) throw Error("Estimated markings in road study.");
        const p = geometry.getAttribute("position");
        const points: V3[] = Array.from({ length: p.count }, (_, i): V3 => [p.getX(i), p.getY(i), p.getZ(i)]);
        for (let i = 0; i < index.count; i += 3) {
          faces.push([points[index.getX(i)], points[index.getX(i+1)], points[index.getX(i+2)], palette[layer]]);
        }
      }
      if (follow) {
        const traces = sector.inventory[0].lanes;
        const first = bayLaneProfiles[parts[0].profile].backward;
        const mid = first + Math.floor((traces.length-first)/2);
        lane.push(...traces[mid].points.slice(lane.length ? 1 : 0));
      }
      return sector.inventory[0].endStation;
    } finally {
      for (const { geometry } of layers) geometry.dispose();
    }
  }

  if (palm) {
    const base: V3[][] = [-500,500].map((x): V3[] => [[x,0,500],[x,0,-500]]);
    const crossing: BaySection[] = [-1,1].map((s): BaySection => ({
      id: s > 0 ? "east" : "west", profile: "i5Through", source, structure: "road",
      guide: [[-480*s,.08,s*freewayOffset],[0,.08,s*freewayOffset],[480*s,.08,s*freewayOffset]],
    }));
    build(crossing, base, 0xc5b78a, false);
    let station = 0;
    for (const [start, end] of [[0,34],[34,56],[56,90]]) {
      const section = guide.slice(start,end+1);
      const span = start === 34;
      const rows = section.map(([x,y,z]): V3[] => {
        const slope = start === 0 ? 80/110 : -80/110;
        const edge = (w: number, height: number): V3 => {
          const u = w / Math.hypot(1, slope);
          return [x+u, height, z+slope*u];
        };
        return [edge(-6-1.7*y,0), edge(-6,y-.09), edge(6,y-.09), edge(6+1.7*y,0)];
      });
      station = build([{
        id: "palm-" + start, source, structure: span ? "span" : "bank", profile, guide: section,
        leftShoulders: section.map(() => .85), rightShoulders: section.map(() => 2.25), startStation: station,
      }], span ? [] : rows, 0x9b9e67);
      if (!span) {
        const [a,b,c,d] = rows[start === 0 ? rows.length-1 : 0];
        quad(a,b,c,d,0xb0a483);
      }
    }
  } else {
    const parts: BaySection[] = [{ id: site, source, profile, structure: bridge ? "span" : "road", guide }];
    if (freeway) parts.push({
      ...parts[0], id: "other", guide: guide.map(p => offset(p,-2*lead,0,0)).reverse(),
    });
    const edge = width / 2 + lead + .5;
    const rows = guide.map(([,y,z]): V3[] => [[-edge,y-.08,z], [edge,y-.08,z]]);
    build(parts, bridge ? [] : rows, strand ? 0xdbc892 : 0x97a36b);
    if (!bridge) {
      for (const s of [-1,1]) {
        const bank = (i: number, w: number, h: number): V3 => [s*(edge+w), h, guide[i][2]];
        const outer = strand ? 28 : 220;
        for (let i = 1; i < rows.length; i++) {
          const k = s > 0 ? 1 : 0;
          quad(rows[i-1][k], rows[i][k], bank(i,10,-.3), bank(i-1,10,-.3),strand ? 0xe6c887 : 0x8b9959);
          quad(bank(i,10,-.3), bank(i-1,10,-.3), bank(i-1,outer,-.3), bank(i,outer,-.3),
            strand ? 0x54b7bb : 0xa4ae72);
        }
      }
    }
  }

  // Context props never touch the road meshes. Use the same local heading
  // on both sides of the deck, including the last straight bank stations.
  function side(i: number, w: number, h: number): V3 {
    const a = guide[Math.max(0,i-1)], b = guide[Math.min(90,i+1)];
    const dx = b[0]-a[0], dz = a[2]-b[2], u = w / Math.hypot(dx,dz);
    return offset(guide[i],u*dz,h,u*dx);
  }
  const rail = (i: number, w: number, h: number) => {
    const a = side(i-1,w,0), b = side(i,w,0);
    const c = side(i,w,h), d = side(i-1,w,h);
    quad(a,b,c,d,0x9e9c92);
    quad(d,c,side(i,w+.28,h),side(i-1,w+.28,h),0xe2deca);
    quad(side(i-1,w+.28,0),side(i,w+.28,0),side(i,w+.28,h),side(i-1,w+.28,h),0xbab7ae);
  };
  for (let i = 1; i < guide.length; i++) {
    if (freeway) rail(i,-lead-.14,.95);
    if ((palm || bridge || freeway) && i%5 === 0) {
      const p = side(i,freeway ? -lead : width/2-.15,.68);
      block(p,.19,7.4,.19,0xbbc5c7,0x647380);
      block(offset(p,freeway ? 0 : -1,7.23,0),freeway ? 4.5 : 2.2,.16,.26,0x6a808b,0x556978);
    }
    if (!palm && !bridge) continue;
    const r = width/2;
    rail(i,-r,.78);
    rail(i,r-.28,.78);
    if (palm && (i <= 34 || i > 56)) continue;
    for (const w of [-r,r]) {
      quad(side(i-1,w,0), side(i,w,0), side(i,w,-1.45), side(i-1,w,-1.45),0x686f74);
    }
    const [x,y,z] = guide[i];
    const shadow = (k: number, w: number): V3 => {
      const [east,h,north] = side(k,w,0);
      return [east+.86*h,.04,north+.4*h];
    };
    quad(shadow(i-1,-r),shadow(i-1,r),shadow(i,r),shadow(i,-r),bridge ? 0x17627f : 0x91896e);
    if (bridge ? i%6 === 3 : [36,40,50,54].includes(i)) {
      block([x,-.4,z],2.6,y-2,2.6,0xb2b3a9,0x80898a);
      block([x,y-2.5,z],width*.67,1.15,2.5,0xa3aaa8,0x767f82);
    }
  }

  if (bridge || strand) {
    const y = bridge ? 0 : -.34;
    quad([-800,y,-800],[800,y,-800],[800,y,800],[-800,y,800],0x268ba0);
    for (let i = 0; i < 260; i++) {
      const x = 190*Math.cos(13*i), z = 310*Math.sin(31*i);
      block([x,y,z],2+i%8,.012,.4,i%3 ? 0x42a5ae : 0x75c8c5,0x3093a1);
    }
  }

  function tree(x: number, y: number, z: number, h: number) {
    block([x,y,z],.34,h,.34,0x907453,0x685342);
    const end = x + Math.sign(x)*h*.8;
    const green = palm ? 0x9c925d : strand ? 0xb29e68 : 0x617548;
    const level = palm ? .03 : -.27;
    if (palm || Math.abs(x) > lead+width/2+10) {
      quad([x,level,z-.25],[x,level,z+.25],[end,level,z+2.5],[end,level,z+1.5],green);
      quad([end-2,level,z+2],[end,level,z+4],[end+2,level,z+2],[end,level,z],green);
    }
    const top: V3 = [x,y+h,z];
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI/6 + x, dx = Math.cos(a), dz = Math.sin(a);
      const tip = offset(top,2.9*dx,i%3-1,2.9*dz);
      const b = offset(top,1.6*dx-.44*dz,1,1.6*dz+.44*dx);
      const c = offset(top,1.6*dx+.44*dz,1,1.6*dz-.44*dx);
      quad(top,b,tip,c,[0x357468,0x467857,0x74964d][i%3]);
    }
  }
  if (!bridge) {
    for (let i = 5; i < 86; i+=2) {
      const [x,y,z] = guide[i];
      if (palm && Math.abs(z) < 30) continue;
      for (const s of [-1,1]) {
        const margin = palm ? 27 : lead + width/2 + (strand ? 5 : 12) + 1.2*Math.sin(i);
        tree(x - lead + s*margin, palm ? 0 : Math.min(-.35, y-.6), z+s*(i%7), 8+Math.cos(i)*1.7);
      }
    }
  }

  // A repeatable distant silhouette supplies scale in the forward view.
  for (let i = -32; i <= 32; i++) {
    const x = i * 14, h = (bridge ? 44 : 18) * (1 + .45*Math.sin(15*i) + .33*Math.cos(11*i));
    const shore: V3 = [x,-4,-395+19*Math.sin(7*i)];
    block(shore,12,h,14,0x88aaba,0x60859a);
    block(offset(shore,1,h,1),7,3,10,0x8a9ba4,0x888e96);
    block([palm ? 380 : -380,-3,x],13,h*.65,14,0xabb8af,0x809e9b);
  }
  return { site, faces, lane, guide };
}

const scenes = new WeakMap<HTMLCanvasElement, ReturnType<typeof scene> & { image: ImageData; depth: Float32Array }>();

export function disposeStudy(canvas: HTMLCanvasElement) {
  scenes.delete(canvas);
}

// No clock or RAF ownership. The caller sets the canvas pixel dimensions and
// drives the normalized camera position for stills, scrubbing, or recording.
export function renderStudy(canvas: HTMLCanvasElement, site: string, camera: string, progress = .36) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Road study needs a 2D canvas.");
  const { width, height } = canvas;
  if (!width || !height || !Number.isFinite(progress)) throw Error("Invalid road study frame.");
  let state = scenes.get(canvas);
  if (!state || state.site !== site || state.image.width !== width || state.image.height !== height) {
    const model = state?.site === site ? state : scene(site);
    state = { ...model, image: ctx.createImageData(width,height), depth: new Float32Array(width*height) };
    scenes.set(canvas,state);
  }
  const { lane, guide, image, depth, faces } = state;
  const position = 33 + 24 * Math.min(1,Math.max(0,progress));
  const i = Math.floor(position);
  const sample = (path: V3[], n = 0) => between(path[i+n],path[i+n+1],position-i);
  const center = sample(guide);
  if (camera === "driver") {
    drawStudy(image,depth,faces,offset(sample(lane),0,1.45,0),offset(sample(lane,2),0,.38,0),83);
  } else if (camera === "aerial") {
    drawStudy(image,depth,faces,offset(center,34,67,53),center,68);
  } else if (camera === "profile") {
    drawStudy(image,depth,faces,offset(center,site === "palm" ? -140 : 107,16,10),offset(center,0,-2,0),80);
  } else {
    throw Error("Unknown road study camera.");
  }
  ctx.putImageData(image,0,0);
}
