import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { swellHeight } from "./coastalWaves.ts";
import { smooth, weatherAt } from "./weather.ts";

// A small coastal pod travels along the outer La Jolla shelf, clear of the marina.
export const laJollaPod = { x: -1186, z: -1895, members: [
  { trail: 0, side: 0, scale: 1, breath: 0 },
  { trail: -3.8, side: 2.2, scale: .9, breath: -.46 },
  { trail: -6.8, side: -1.7, scale: .82, breath: -1.64 },
] };

export function dolphinPose(index: number, seconds: number, waterSeconds: number) {
  const { trail, side, scale, breath } = laJollaPod.members[index];
  const track = 2 * Math.PI * (seconds % 60) / 60 + trail / 15;
  const along = (15 + side) * Math.sin(track), offshore = 7 - (7 + side) * Math.cos(track);
  const x = laJollaPod.x + .6 * along - .8 * offshore;
  const z = laJollaPod.z - .8 * along - .6 * offshore;
  const forward = (15 + side) * Math.cos(track), seaward = (7 + side) * Math.sin(track);
  const yaw = Math.atan2(.6 * forward - .8 * seaward, -.8 * forward - .6 * seaward);
  const weather = weatherAt(waterSeconds, x, z);
  // Unequal intervals let individuals roll through the surface in loose succession.
  const longBeat = 2 * Math.PI * (seconds % 60) / 60;
  const cycle = 4 * longBeat + .36 * Math.sin(longBeat) + breath;
  const hump = .5 + .5 * Math.cos(cycle);
  const lift = hump ** 4;
  const excursion = 1.53 - .19 * weather.storm;
  const height = -1.4 + excursion * lift;
  const verticalSpeed = -2 * excursion * hump ** 3 * Math.sin(cycle) * (4 + .36 * Math.cos(longBeat)) * Math.PI / 30;
  const speed = Math.hypot(forward, seaward) * Math.PI / 30;
  const surface = swellHeight(x, z, waterSeconds);
  return { x, z, surface, y: surface + height, yaw,
    pitch: -Math.atan2(verticalSpeed, speed) * .78,
    tail: .88 * Math.sin(seconds * 3.85 + index * 1.55), scale };
}

type Point = [number, number, number];
type Section = [number, number, number, number]; // z, centre height, half width, half height

/** Local +Z is the rostrum. All swimmers share this original metre-scale mesh. */
export function bottlenoseGeometry() {
  const geometry = new BufferGeometry();
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const back = new Color("#495963"), flank = new Color("#8a999e"), belly = new Color("#c6ceca");
  const fin = new Color("#4a5b64"), iris = new Color("#172326"), tint = new Color();
  function loft(rings: Point[][], color: (angle: number) => Color) {
    const base = positions.length / 3, count = rings[0].length;
    for (let i = 0; i < rings.length; i++) {
      for (let j = 0; j < count; j++) {
        positions.push(...rings[i][j]);
        const c = color(2 * Math.PI * j / count);
        colors.push(c.r, c.g, c.b);
        const a = base + i * count + j, b = base + i * count + (j + 1) % count;
        if (i + 1 < rings.length) indices.push(a, b, a + count, b, b + count, a + count);
      }
    }
    for (let j = 1; j < count - 1; j++) {
      const end = base + (rings.length - 1) * count;
      indices.push(base, base + j + 1, base + j, end, end + j, end + j + 1);
    }
  }
  function roundBody(sections: Section[], offsetX: number, sides: number, color: (angle: number) => Color) {
    loft(sections.map(([z, y, width, height]) => Array.from({length: sides}, (_, j): Point => {
      const angle = 2 * Math.PI * j / sides;
      return [offsetX + width * Math.cos(angle), y + height * Math.sin(angle), z];
    })), color);
  }
  // The gently humped melon narrows abruptly into a long, low beak; the tail stock flattens laterally.
  roundBody([
    [-1.45,-.03,.036,.035], [-1.33,-.02,.056,.075], [-1.12,-.014,.083,.12],
    [-.88,.005,.12,.16], [-.61,.045,.19,.216], [-.28,.085,.26,.273],
    [.04,.085,.309,.309], [.34,.075,.306,.29], [.58,.06,.258,.245],
    [.76,.06,.208,.20], [.89,.052,.172,.168], [.96,.031,.139,.123],
    [1.005,-.008,.109,.068], [1.13,-.012,.085,.048], [1.26,-.01,.066,.037], [1.31,-.006,.024,.02],
  ], 0, 20, angle => {
    const h = Math.sin(angle);
    return h < 0 ? tint.copy(flank).lerp(belly, smooth(.08, .87, -h)) : tint.copy(flank).lerp(back, smooth(.03, .76, h));
  });
  // Each swept foil is a stack of elliptical cross-sections from root to tip.
  function foil(sections: [Point, number, number][], axis: "x" | "y", sign: number) {
    loft(sections.map(([[x, y, z], chord, thickness]) => Array.from({ length: 10 }, (_, j): Point => {
      const a = 2 * Math.PI * j / 10;
      if (axis === "y") return [x + thickness * Math.sin(a), y, z + chord * Math.cos(a)];
      return [x, y - sign * thickness * Math.sin(a), z + chord * Math.cos(a)];
    })), () => fin);
  }
  foil([[[0,.28,-.19],.285,.075], [[0,.41,-.22],.224,.051], [[0,.56,-.26],.141,.034],
    [[0,.69,-.34],.074,.019], [[0,.762,-.433],.013,.005]], "y", 1);
  for (const side of [-1, 1]) {
    // Notched horizontal flukes and lowered pectoral fins have distinct silhouettes.
    foil([[[side*.028,-.035,-1.35],.065,.036], [[side*.15,-.042,-1.375],.155,.04],
      [[side*.344,-.057,-1.44],.102,.029], [[side*.515,-.079,-1.54],.047,.015],
      [[side*.564,-.082,-1.59],.009,.005]], "x", side);
    foil([[[side*.21,-.005,.42],.18,.052], [[side*.32,-.10,.34],.156,.047],
      [[side*.46,-.23,.23],.098,.031], [[side*.55,-.31,.115],.021,.012]], "x", side);
    roundBody([[.682,.045,.008,.009],[.696,.046,.018,.019],[.718,.045,.007,.009]], side*.227, 8, () => iris);
  }
  geometry.setIndex(indices);
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // The tail and its two flukes flex vertically from the tail stock during each stroke.
  const bend = positions.map((_, i) => i % 3 === 1 ? .26 * smooth(.38, 1.55, -positions[i + 1]) : 0);
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [new Float32BufferAttribute(bend, 3)];
  geometry.computeBoundingSphere();
  return geometry;
}

/** A thin pair of tapered bow ripples for the instant each back breaks the water. */
export function dolphinWakeGeometry() {
  const position: number[] = [], color: number[] = [], index: number[] = [];
  const foam = new Color("#d6e4de");
  for (const side of [-1, 1]) {
    const base = position.length / 3;
    for (let i=0; i<=12; i++) {
      const t=i/12, curve=Math.sin(Math.PI*t);
      const spread=.065+.82*t+.18*curve, width=.012+.067*curve;
      for (let edge=-1; edge<=1; edge++) {
        position.push(side*(spread+edge*width),0,.88-3.12*t);
        color.push(foam.r,foam.g,foam.b,edge===0 ? .65*Math.sqrt(curve) : 0);
      }
      if (i===12) continue;
      for (let j=0; j<2; j++) {
        const a=base+3*i+j;
        if (side>0) index.push(a,a+1,a+3,a+1,a+4,a+3);
        else index.push(a,a+3,a+1,a+1,a+3,a+4);
      }
    }
  }
  const g=new BufferGeometry();
  g.setIndex(index);
  g.setAttribute("position",new Float32BufferAttribute(position,3));
  g.setAttribute("color",new Float32BufferAttribute(color,4));
  g.computeVertexNormals();
  return g;
}

export const kelpSchool = { x: -1176, z: -1885, count: 36 };

// A reproducible, loose three-dimensional school within the first La Jolla kelp bed.
const schoolMembers = Array.from({ length: kelpSchool.count }, (_, i) => {
  const longitude = i * 2.399963, level = 1 - 2 * (i + .5) / kelpSchool.count;
  const radius = (.5 + .5 * ((i * 17) % 37) / 36) * Math.sqrt(1 - level * level);
  return { along: 1.03 * radius * Math.cos(longitude), side: .58 * radius * Math.sin(longitude),
    depth: .31 * level, scale: .78 + .31 * ((i * 13) % 31) / 30, phase: longitude };
});

export function schoolCourse(seconds: number) {
  const t = 2 * Math.PI * (seconds % 30) / 30;
  const x = kelpSchool.x + 1.1 * (1 - Math.cos(t)), z = kelpSchool.z + 2.6 * Math.sin(t);
  const yaw = Math.atan2(1.1 * Math.sin(t), 2.6 * Math.cos(t));
  return { x, z, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw) };
}

export function baitfishPose(index: number, seconds: number, course: ReturnType<typeof schoolCourse>, swell: number) {
  const { along, side, depth, scale, phase } = schoolMembers[index];
  const regroup = Math.sin(seconds * .73 + phase);
  const forward = along + .074 * regroup, across = side + .046 * Math.sin(seconds * .89 + phase);
  const x = course.x + forward * course.sin + across * course.cos;
  const z = course.z + forward * course.cos - across * course.sin;
  const y = -1.40 + .24 * swell + depth + .065 * Math.sin(seconds * .74 + phase);
  return { x, y, z, scale, yaw: course.yaw + .12 * regroup,
    roll: .15 * Math.sin(seconds * 1.05 + phase), tail: Math.sin(seconds * 9.2 + phase) };
}

/** A narrow silver flank, blue-green back, small mouth and forked vertical caudal fin. */
export function anchovyGeometry() {
  const g = new BufferGeometry();
  const pos: number[] = [], rgb: number[] = [], index: number[] = [];
  const spine = new Color("#507c83"), stripe = new Color("#d9ede7"), belly = new Color("#b6ccd1");
  const fins = new Color("#a0b4a5"), eye = new Color("#172934"), tint = new Color();
  const point = (x: number, y: number, z: number, c: Color) => {
    pos.push(x, y, z);
    rgb.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };
  const rings = [
    [-.071,.003,.004], [-.050,.006,.009], [-.018,.011,.016], [.021,.014,.020],
    [.049,.013,.020], [.067,.009,.014], [.083,.003,.006], [.087,.001,.002],
  ];
  const sides = 10;
  for (const [i, [z, width, height]] of rings.entries()) {
    for (let j = 0; j < sides; j++) {
      const angle = j * 2 * Math.PI / sides, h = Math.sin(angle);
      const c = h >= 0 ? tint.copy(stripe).lerp(spine, smooth(.01, .73, h)) : tint.copy(stripe).lerp(belly, -h);
      const a = point(width * Math.cos(angle), height * h, z, c);
      const b = i * sides + (j + 1) % sides;
      if (i + 1 < rings.length) index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  // Each lobe and fin is a thin closed wedge with its own side faces.
  function wedge(outline: [number, number][], thickness: number) {
    const midY = outline.reduce((sum, [y]) => sum + y, 0) / outline.length;
    const midZ = outline.reduce((sum, [,z]) => sum + z, 0) / outline.length;
    const perimeter = outline.map(([y,z]) => point(0, y, z, fins));
    const port = point(-thickness, midY, midZ, fins), starboard = point(thickness, midY, midZ, fins);
    for (let j = 0; j < perimeter.length; j++) {
      const a = perimeter[j], b = perimeter[(j + 1) % perimeter.length];
      index.push(starboard, b, a, port, a, b);
    }
  }
  wedge([[.001,-.067],[.010,-.078],[.029,-.105],[.003,-.089],[-.001,-.074]], .0018);
  wedge([[-.001,-.074],[-.003,-.089],[-.025,-.104],[-.009,-.078],[.001,-.067]], .0018);
  wedge([[.014,-.023],[.018,.022],[.034,.004]], .0017);
  wedge([[-.011,-.045],[-.024,-.045],[-.017,-.018]], .0012);
  for (const side of [-1, 1]) {
    const centre = point(side*.0119,.005,.059,eye);
    const eyeRing = Array.from({ length: 8 }, (_, j) => {
      const a = side * j * Math.PI / 4;
      return point(side*.0117, .005 + .0038*Math.cos(a), .059 + .0038*Math.sin(a), eye);
    });
    for (let j = 0; j < 8; j++) index.push(centre, eyeRing[j], eyeRing[(j+1)%8]);
  }
  g.setIndex(index);
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(rgb, 3));
  g.computeVertexNormals();
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [new Float32BufferAttribute(pos.map((_, i) =>
    i % 3 === 0 ? .021 * smooth(.005, .105, -pos[i+2]) : 0), 3)];
  g.computeBoundingSphere();
  return g;
}
