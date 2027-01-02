import { BufferGeometry, Float32BufferAttribute } from "three";
import { plantRecorder } from "./palmPlacements.ts";
import cycle from "../../../avenlab-server/src/world/palmCycle.json" with { type: "json" };
import plan from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };

type Point = [number, number, number];
type Layer = { layer: number; geometry: BufferGeometry };
type Profile = { stations?: number[][]; bike?: number[][]; flyover?: number[][]; low?: number[][] };

// Shared regional palette. None of these batches are road, paint or terrain
// inputs for the lane detector, elevation probes or procedural street furniture.
const stone = 7, sage = 9, sand = 10, clay = 11, leaf = 12, bark = 13;
const gold = 16, white = 17, jade = 18, lime = 19, asphalt = 20, flower = 22;
const tau = Math.PI * 2;

function sample(rows: number[][], x: number, col: number) {
  let i = 1;
  while (i + 1 < rows.length && rows[i][0] < x) ++i;
  const a = rows[i - 1], b = rows[i];
  return a[col] + (b[col] - a[col]) * (x - a[0]) / (b[0] - a[0]);
}

// The street scheduler can advance the same sequence without drawing a
// crown. A saved site can then replay its plants independently of load order.
export function gardenSequence(seed: number) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  return { random, state: () => seed, reset: (value: number) => { seed = value; } };
}

// A crossing and its approach vegetation each own one batch per regional
// material. A private seed keeps their placement independent of load order.
export function gardenBrush(seed: number, compact = false) {
  const batches = new Map<number, number[]>();
  const plants = plantRecorder(batches);
  const sequence = gardenSequence(seed);
  const random = sequence.random;
  let instances = false;
  function replay(start: number, direct: boolean, emit: () => void) {
    const prior = sequence.state(), previous = instances;
    sequence.reset(start);
    instances = direct;
    try { emit(); } finally {
      instances = previous;
      sequence.reset(prior);
    }
  }
  function tri(color: number, a: Point, b: Point, c: Point) {
    if (plants.capture(a,b,c)) return;
    let data = batches.get(color);
    if (!data) batches.set(color, data = []);
    data.push(...a, ...b, ...c);
  }
  function quad(color: number, a: Point, b: Point, c: Point, d: Point) {
    tri(color, a, b, c);
    tri(color, a, c, d);
  }
  // Trunks and forked limbs keep a continuous taper, including the root flare.
  function stem(a: Point, b: Point, r: number, s: number, color = bark, sides = 6) {
    const ring = ([x, y, z]: Point, radius: number, i: number): Point =>
      [x + radius * Math.cos(i * tau / sides), y, z + radius * Math.sin(i * tau / sides)];
    for (let i = 0; i < sides; ++i) {
      quad(color, ring(a, r, i), ring(b, s, i), ring(b, s, i+1), ring(a, r, i+1));
    }
  }

  // A leaning Washingtonia trunk, hanging dry skirt and three tiers of
  // palmate fronds. Each fan has a stiff rib and pleated, split leaf tips.
  function palm([x,y,z]: Point, height: number) {
    const lean = .65 * (random() - .5), drift = .52 * (random() - .5);
    const size = Math.min(1, .52 + height * .05);
    const trunk = (f: number): Point => [x + lean*f*f, y + height*f, z + drift*f*f];
    const [u, v, w] = trunk(1);
    stem(trunk(-.11), trunk(.09), .43*size, .235*size);
    stem(trunk(.09), trunk(.9), .235*size, .16*size);
    stem(trunk(.9), trunk(1), .16*size, .33*size);
    for (const h of compact ? [.24,.78] : [.17,.45,.67,.88]) {
      const radius = .235 - .075*(h-.09)/.81;
      stem(trunk(h),trunk(h+.012),(radius+.014)*size,(radius-.004)*size,stone);
    }
    const phase = random()*tau;
    for (let i = 0; i < 11; ++i) {
      const angle = phase + i*tau/11, a = Math.cos(angle), b = Math.sin(angle);
      const skirt = (d: number, h: number, side: number): Point =>
        [u + size*(a*d-b*side), v + size*h, w + size*(b*d+a*side)];
      tri(i%3 ? bark : stone, skirt(.44,-.08,-.22), skirt(.46,-.05,.22),
        skirt(.49 + random()*.22,-.85-random()*.85,0));
    }
    for (let i = 0; i < 17; ++i) {
      if (compact && i%4===2) continue;
      const angle = phase + i*2.39996, a = Math.cos(angle), b = Math.sin(angle);
      const rise = -.64 + i*.134, reach = (1.29 - Math.abs(rise)*.35)*(.86+.14*random());
      const point = (d: number, h: number, side = 0): Point =>
        [u + size*(a*d-b*side), v + size*h, w + size*(b*d+a*side)];
      const root = point(.06,0), joint = point(reach*.85,rise*.68);
      const hue = i < 7 ? leaf : i%4 === 0 ? jade : lime;
      quad(leaf, point(0,0,-.072), point(0,0,.072),
        point(reach*.87,rise*.68,.043), point(reach*.87,rise*.68,-.043));
      const fold = (j: number, tip: boolean): Point => {
        const t = (j - 3) / 3, arc = 1 - t*t;
        return point(reach*(1.02 + arc*(tip ? .94 : .54)),
          rise*(.84 + arc*(tip ? .7 : .45)) - (tip ? .28 : 0) - .18*t*t + (j%2)*.085,
          t*(tip ? .87 : .67));
      };
      for (let j = 0; j < 6; ++j) {
        const l = fold(j,false), r = fold(j+1,false);
        tri(hue, joint, l, r);
        tri(j%3 === 0 ? leaf : hue, l, fold(j+.5,true), r);
      }
      if (i > 12) tri(lime, root, point(.35,1.14,-.17), point(.44,1.92,.07));
    }
  }

  // Low irregular crowns work as foliage, flower trusses and river cobbles.
  function mound([x,y,z]: Point, radius: number, h: number, base: number, sun = base) {
    const angle = random()*tau;
    const edge = (j: number): Point => {
      const theta = angle + j*tau/5;
      return [x+radius*Math.cos(theta),y+h*(.27+.12*(j%2)),z+.84*radius*Math.sin(theta)];
    };
    const top: Point = [x+.17*radius,y+h,z-.1*radius], root: Point = [x,y-.32*h,z];
    for (let i = 0; i < 5; ++i) {
      const a = edge(i), b = edge((i+1)%5);
      tri(i%3 === 0 ? base : sun, top, b, a);
      tri(base, root, a, b);
    }
  }

  function tree([x,y,z]: Point, h: number) {
    const fork: Point = [x-.27,y+.51*h,z+.16];
    stem([x,y-.7,z],fork,.34,.20);
    for (let i = 0; i < (compact ? 4 : 5); ++i) {
      const a = i*2.4, scale = h*(.17+random()*.09);
      const crown: Point = [x+scale*Math.cos(a), y+h*(.66+.07*i), z+scale*Math.sin(a)];
      stem(fork,crown,.125,.052,bark,4);
      mound(crown, .28*h,.31*h,leaf,i%2 ? leaf : lime);
      if (!compact || i===3) mound([crown[0]-.68,crown[1]+.07*h,crown[2]+.5], .2*h,.22*h, leaf, lime);
    }
  }

  function bush([x,y,z]: Point, r: number, bloom: boolean) {
    for (let i = 0; i < (compact ? 3 : 4); ++i) {
      const a = i*2.4;
      const u=x+.42*r*Math.cos(a), v=z+.42*r*Math.sin(a), h=r*(.65+.32*random());
      mound([u,y+.06*r,v],r*.73,h,leaf,i%2 ? lime : leaf);
      if (bloom) {
        const heart: Point = [u,y+.85*h,v];
        for (let j = 0; j < 7; ++j) {
          const phi = j*2.4, l=.24*r*Math.cos(phi), d=.24*r*Math.sin(phi);
          const top = y+h+r*(.05+.17*(j%2));
          tri(j%3 ? flower : clay, heart,
            [u+l-.52*d,top,v+d+.52*l],[u+l+.52*d,top+.044,v+d-.52*l]);
        }
      }
    }
  }

  // Blue-green agaves with a folded center rib and progressively steeper leaves.
  function agave([x,y,z]: Point, r: number) {
    for (let i = 0; i < 16; ++i) {
      if (compact && i%3===2) continue;
      const theta=2.4*i, a=Math.cos(theta), b=Math.sin(theta);
      const d=r*(1-i*.044), h=r*(.28+i*.061), width=.15*r;
      const root: Point = [x,y-.13,z];
      const point = (f: number, lift: number, s: number): Point =>
        [x+d*f*a-b*s, y+h*f+lift, z+d*f*b+a*s];
      const rib=point(.45,-.10*r,0), tip=point(1,0,0);
      for (const side of [-1,1]) {
        const edge=point(.48,-.03*r,side*width);
        const hue=side===1 ? jade : i%3 ? sage : lime;
        tri(hue,root,rib,edge);
        tri(hue,edge,rib,tip);
      }
    }
  }

  function finish(anchor?: BufferGeometry): Layer[] {
    const layers = [...batches].map(([layer, vertices]) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position",new Float32BufferAttribute(vertices,3));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      plants.tag(layer, geometry);
      return { layer, geometry };
    });
    if (!anchor && !layers.length && plants.hasSites()) {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute([], 3));
      layers.push({ layer: leaf, geometry });
    }
    plants.bind(anchor ?? layers[0]?.geometry);
    return layers;
  }
  return {
    tri, quad, random, mound, finish, replay,
    // Keep a single distant silhouette for scrub on the freeway cuts.
    // Only this green mound gets a bush instance. Stone riprap and parts
    // of other plants also use mound() and must stay outside the swap.
    scrub: (p: Point, r: number, height: number) =>
      plants.draw("bush", p, () => mound(p,r,height,leaf,lime), instances),
    // Retire the faceted palm and broadleaf meshes. Measure their original
    // crowns to preserve placement and random sequence, even on legacy pages.
    palm: (p: Point, h: number) => plants.draw("palm", p, () => palm(p,h), true),
    tree: (p: Point, h: number) => plants.draw("tree", p, () => tree(p,h), true),
    bush: (p: Point, r: number, bloom: boolean) =>
      plants.draw(bloom ? "flower" : "bush", p, () => bush(p,r,bloom), instances),
    agave: (p: Point, r: number) => plants.draw("agave", p, () => agave(p,r), instances)
  };
}

// Produce the same landscape in Free Drive, the road camera and the guided
// drive. The admitted crossing stream owns these geometries until eviction.
export function palmGarden(profile: Profile = plan as Profile): Layer[] {
  const { bike, stations: edges } = profile;
  if (!bike || !edges || bike.length < 2 || edges.length < 2) return [];
  const { quad, random, mound, palm, tree, bush, agave, finish } = gardenBrush(7541);
  const northZ = (x: number) => sample(edges,x,3);
  const southZ = (x: number) => sample(edges,x,4);
  const edgeY = (x: number, north: boolean) => sample(edges,x,1)
    - Math.abs((north ? northZ : southZ)(x) - sample(edges,x,2))*sample(edges,x,7);
  const pathY = (x: number) => sample(bike,x,1);
  const pathZ = (x: number) => sample(bike,x,2);
  const west = bike[0][0], east = bike[bike.length-1][0];
  const bridgeStart = 7015.635, bridgeEnd = 7128;
  const approaches=[[west,bridgeStart],[bridgeEnd,7139],[7181,east]];

  // Width is measured along Z just as it is on the native top faces.
  // Asphalt dips under the ramp before the jointed concrete crossing.
  const path = (x: number, d: number, lift = 0): Point => [x,pathY(x)+lift,pathZ(x)+d];
  function stripe(color: number, a: number, b: number, l: number, r: number, h: number) {
    quad(color,path(a,l,h),path(a,r,h),path(b,r,h),path(b,l,h));
  }
  const segments = [...new Set([...bike.map(row=>row[0]),7139,7181])].sort((a,b)=>a-b);
  for (let i=1; i<segments.length; ++i) {
    const a=segments[i-1], b=segments[i];
    const paved = a < bridgeStart;
    // palmNorthGarden paints the green crossing directly on the exit.
    if (a>=7139 && b<=7181) continue;
    stripe(paved ? asphalt : sand, a,b,-1.5,1.5,0);
    for (const d of [-1.43,1.43]) stripe(paved ? white : stone,a,b,d-.045,d+.045,.012);
    if (!paved) for (let x=a; x<b-.05; x+=3.5) stripe(stone,x,x+.022,-1.5,1.5,.009);
    for (let x=a; x<b; x+=6) stripe(paved ? gold : asphalt,x,Math.min(x+1.8,b),-.04,.04,.016);
  }
  // A bicycle stencil drawn in local path coordinates, including both rims.
  // The cycle crossing owns all earlier stencils, including the rejoin.
  for (const x of [west+4,7054,7134]) {
    const ink = x < bridgeStart ? white : asphalt;
    function line(a: number, b: number, c: number, d: number) {
      const scale = .033 / Math.hypot(c-a,d-b), u=(d-b)*scale, v=(a-c)*scale;
      const p = (s: number, t: number): Point => path(x+s,.73+t,.021);
      quad(ink,p(a-u,b-v),p(a+u,b+v),p(c+u,d+v),p(c-u,d-v));
    }
    for(const wheel of [-.55,.55]) for (let i=0; i<12; ++i) {
      const a=i*tau/12, b=(i+1)*tau/12;
      line(wheel+.27*Math.cos(a),.13+.27*Math.sin(a),
        wheel+.27*Math.cos(b),.13+.27*Math.sin(b));
    }
    line(-.55,.13,-.03,.13);
    line(-.03,.13,-.21,-.31);
    line(-.55,.13,-.17,-.21);
    line(-.17,-.21,.37,-.21);
    line(.37,-.21,-.03,.13);
    line(.55,.13,.29,-.4);
    line(.29,-.4,.48,-.4);
    line(-.34,-.31,-.12,-.31);
  }

  // Form a gravel shoulder and battered bank on both sides of each
  // approach. The pale riprap follows the slope on a winding alignment.
  const rill = (x: number) => 5.3 + 1.1*Math.sin(.18*x) + .5*Math.cos(.37*x);
  function bank(x: number, north: boolean, d: number): Point {
    const y = north ? edgeY(x,true)-.014 : pathY(x)-.025;
    const z = north ? northZ(x)-d : pathZ(x)+1.5+d;
    const fall = Math.min(1,Math.max(0,(d-1.35)/15.15));
    return [x, y - .055*Math.min(d,1.35) - (y-1.88)*fall, z];
  }
  function slope(x: number, north: boolean) {
    const middle=rill(x);
    return [0,1.35,middle-.8,middle+.8,10.5,16.5].map(d=>bank(x,north,d));
  }
  function wall(a: Point, b: Point) {
    quad(stone,a,b,[b[0],1.45,b[2]],[a[0],1.45,a[2]]);
  }
  for (const [start,end] of approaches) {
    for (const north of [true,false]) {
      // The north bank starts opposite the bearing, upstream of the new
      // bike rejoin on the south edge. Keep the palms on their own slope.
      const begin=north && end===bridgeStart ? profile.flyover?.at(-1)?.[0] ?? start : start;
      const rows=[begin,end,...[...bike,...edges].map(row=>row[0]).filter(x=>x>begin && x<end)];
      for (let x=begin+2; x<end-.01; x+=2) if (rows.every(v=>Math.abs(v-x)>.05)) rows.push(x);
      const stations=[...new Set(rows)].sort((a,b)=>a-b);
      for(let i=1; i<stations.length; ++i) {
        if(north && end===bridgeStart && stations[i]>6958) continue;
        const a=slope(stations[i-1],north), b=slope(stations[i],north);
        for (let j=1; j<a.length; ++j) {
          const hue = j===3 ? white : j===1 || j===5 ? stone : sand;
          quad(hue,a[j-1],a[j],b[j],b[j-1]);
        }
        // Wing walls close the slopes into the two bridge abutments.
        for (const edge of [a,b]) {
          if (edge[0][0]!==begin && edge[0][0]!==end) continue;
          if (edge[0][0]===7139 || edge[0][0]===7181) continue;
          for (let j=1; j<edge.length; ++j) wall(edge[j-1],edge[j]);
        }
      }
      for (let x=begin+.6; x<end-.5; x+=.97+random()*.6) {
        if(north && end===bridgeStart && x>6956) continue;
        const d=rill(x)+(random()-.5)*1.9, radius=.16+random()*.24;
        mound(bank(x,north,d),radius,radius*.89,stone,random()<.7 ? white : sand);
      }
    }
  }

  // The separated trail and its old planting strip now belong to the hill.
  // Seal the curb only within the surveyed roadside bike profile.
  function strip(x: number, t: number): Point {
    const z = southZ(x), y = edgeY(x,false)-.018;
    return [x,y+(pathY(x)-.018-y)*t,z+(pathZ(x)-1.5-z)*t];
  }
  for (const [lo,hi] of approaches) {
    const rows = [...new Set([lo,hi,...[...bike,...edges].map(r=>r[0]).filter(x=>x>lo && x<hi)])]
      .sort((a,b)=>a-b);
    for (let i=1; i<rows.length; ++i) {
      const a=rows[i-1], b=rows[i];
      quad(stone,strip(a,0),strip(a,1),strip(b,1),strip(b,0));
    }
    if (lo!==7181) wall(strip(lo,0),strip(lo,1));
    if (hi!==7139) wall(strip(hi,0),strip(hi,1));
  }

  // Keep tall crowns to either side of the raised connector. The nearest
  // fronds end above the gravel, leaving the trail and both road edges open.
  for (const [x,d,h] of [[6940,4.4,10],[6946,7.6,8.1],[6952,3.9,11.7],
    [7133,4,8.5],[7189,5.6,8.7]]) palm(bank(x,true,d),h);
  for (const [x,d,h] of [[7133,4,9.2],[7188,4.6,10.5]]) {
    palm(bank(x,false,d),h);
  }
  for (const [x,d,h] of [[7198,7,6.2]]) tree(bank(x,true,d),h);
  for (const [x,d,h] of [[7203,6,7.8]]) tree(bank(x,false,d),h);
  for (const north of [true,false]) {
    for (const [a,b] of [[west+2,bridgeStart-1.5],[bridgeEnd+2,7134],[7187,7212]]) {
      for (let x=a; x<b; x+=2.5+random()*1.7) {
        if(north && x>6954 && x<bridgeStart) continue;
        bush(bank(x,north,(north?3.85:1.8)+random()*.95),.74+random()*.76,random()<.58);
        if (random()<.6) agave(bank(x+1.17,north,north?3.5:1.28),.49+random()*.58);
        if ((north || x>7001) && random()<.64) bush(bank(x,north,7.1+random()*2.5),1.2+random()*.82,false);
      }
    }
  }

  // Keep the raised flower beds on the upper bank. The I-5 verge is a
  // separate surface several metres below the east end of the bridge.
  for (const north of [true,false]) for (const x of [7129.8,7132.1,7134.6]) {
    bush(bank(x,north,3.3),1.12,true);
    agave(bank(x-.47,north,5.5),.93);
  }

  // The connector now sits on the shared native approach grid.
  const low = profile.low ?? [];
  if (low.length>=2) {
    // The low slip road separates the fan palm grove from the rising ramp.
    // Keep all trunks on the outer slope beyond its actual southern edge.
    function grove(x: number, d: number): Point {
      const y=sample(low,x,1)-.05;
      const fall=Math.max(0,(d-1.8)/5.7);
      const shoulder=sample(low,x,2)+sample(low,x,3);
      // Keep the grove beyond the actual curve, including the approach
      // where the path pulls out before crossing. Keep sightlines low.
      const toe=Math.max(shoulder,sample(cycle.route,x,2)+1.95);
      return [x,y-.1*Math.min(d,1.8)-(y-2)*fall,toe+d];
    }
    const rows=cycle.route.filter(row=>row[0]>=6780 && row[0]<=cycle.crossing[1]);
    for (let i=1; i<rows.length; ++i) {
      const a=rows[i-1][0], b=rows[i][0];
      if(grove(a,0)[2]>sample(low,a,2)+sample(low,a,3)) {
        const rim=(x:number):Point=>[x,sample(low,x,1)-.26,sample(low,x,2)+sample(low,x,3)];
        quad(stone,rim(a),grove(a,0),grove(b,0),rim(b));
      }
      for (const [l,r,hue] of [[0,1.8,stone],[1.8,3.1,sand],[3.1,4.3,white],[4.3,7.5,stone]]) {
        quad(hue,grove(a,l),grove(a,r),grove(b,r),grove(b,l));
        if (i===1) wall(grove(a,l),grove(a,r));
        if (i===rows.length-1) wall(grove(b,l),grove(b,r));
      }
    }
    for (const [x,d,h] of [[6785,4.6,8.5],[6794,4.5,9.3],[6811,4.7,9.5],[6825,4.8,8.7],
      [6831,4.5,10.2],[6836,5.1,7.9],[6848,4.8,9.2],[6855,4.8,7.4],[6880,4.5,10.4],
      [6896,4.2,8.7],[6908,4.8,9.7],[6922,4.9,8.3],[6931,4.4,9.2]]) {
      palm(grove(x,d),h);
    }
    for (let x=6782; x<cycle.crossing[0]-1.5; x+=4.2) {
      const near=Math.abs(x-cycle.crossing[0])<8;
      bush(grove(x,1.78),near ? .48 : 1.14,random()<.5);
      agave(grove(x+1.35,1.17),near ? .52 : .91);
      mound(grove(x,3.5),.56,.48,stone,white);
    }
  }

  // The planted frontage meets the new north walk. East of Saturn
  // the south edge is an unpaved shoulder alongside the bicycle lane.
  if(edges[0][0]<6524) for(const side of [-1,1]) {
    const end=side===1?cycle.route[0][0]:6774;
    const start=side===1?0:2.15;
    const edge=(x:number,d:number,lift=0):Point=>{
      const taper=side===1 && lift>0 ? Math.min(1,(end-x)/4) : 1;
      return [x,edgeY(x,side<0)+lift*taper,sample(edges,x,side<0?3:4)+side*d];
    };
    for(let x=6524;x<end;x+=2) {
      const b=Math.min(end,x+2);
      quad(sand,edge(x,start,-.01),edge(b,start,-.01),edge(b,8.4,.02),edge(x,8.4,.02));
      quad(leaf,edge(x,8.4,.02),edge(b,8.4,.02),edge(b,13,-3.6),edge(x,13,-3.6));
    }
    for(let x=6530;x<end-7;x+=3.75+random()*2) {
      bush(edge(x,3.55,.06),.52+.69*random(),random()<.29);
      if(random()>.54) agave(edge(x+1.55,4.7,.04),.8);
    }
    for(let x=6535;x<end-9;x+=17+random()*9) {
      const base=edge(x,6.4,.02);
      if(random()<.42) palm(base,6.5+3.7*random());
      else tree(base,3.6+2.7*random());
    }
  }

  return finish();
}
