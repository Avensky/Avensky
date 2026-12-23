import { fleetBay } from "./enginePose.ts";
import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Kit } from "./engineBuild.ts";

type XYZ = [number, number, number];
const TAU = 2 * Math.PI;
const up = new Vector3(0, 1, 0);
const metals = {
  alloy: [0x9aa3b0, 0.34, 0.74],
  polished: [0xd5dbdf, 0.23, 0.88],
  iron: [0x484c54, 0.53, 0.69],
  graphite: [0x24272d, 0.38, 0.55],
  rubber: [0x11121a, 0.7, 0.04],
  orange: [0xe45810, 0.51, 0.04],
  brass: [0xd79a4e, 0.29, 0.72],
  red: [0xb52521, 0.32, 0.37],
  black: [0x030406, 0.92, 0.0],
} as const;
type Finish = keyof typeof metals;
const point = (xyz: XYZ) => new Vector3(...xyz);

// All pieces are authored in the same bay frame (+Z to the nose). Merge the fixed
// surfaces by finish once. Rotors stay separate to spin around their actual shaft.
export function buildHardware(kit: Kit, base: "overlay" | "bay", intake = false, cooler = false, vehicle = "") {
  const root = new Group();
  const layout = fleetBay(vehicle);
  root.userData.layout = layout;
  let transverse = false;
  root.name = "Inspection · " + kit;
  const batches = new Map<Finish, BufferGeometry[]>(),
    materials = new Map<Finish, MeshStandardMaterial>();
  const rotors: Group[] = [];
  const owned: BufferGeometry[] = [];
  const mat = (finish: Finish) => {
    if (!materials.has(finish)) {
      const [color, roughness, metalness] = metals[finish];
      materials.set(
        finish,
        new MeshStandardMaterial({
          name: "Compressor · " + finish,
          color,
          roughness,
          metalness,
          side: DoubleSide,
        }),
      );
    }
    return materials.get(finish)!;
  };
  function add(g: BufferGeometry, m: Finish, p: XYZ = [0, 0, 0], q?: Quaternion) {
    if (q) g.applyQuaternion(q);
    g.translate(...p);
    // Turn the power unit around its mount, keeping the firewall and rails fixed.
    if (transverse) g.translate(0,0,.048).rotateY(-Math.PI/2).translate(0,0,-.048);
    g.deleteAttribute("uv");
    const list = batches.get(m) ?? [];
    batches.set(m, list);
    if (g.index) {
      list.push(g.toNonIndexed());
      g.dispose();
    } else list.push(g);
  }
  const box = (p: XYZ, size: XYZ, m: Finish, r = 0) =>
    add(r ? new RoundedBoxGeometry(...size, 2, r) : new BoxGeometry(...size), m, p);
  function shaft(a: XYZ, b: XYZ, r: number, m: Finish, n = 20, r2 = r) {
    const v = point(b).sub(point(a)),
      p = point(a).addScaledVector(v, 0.5);
    add(
      new CylinderGeometry(r2, r, v.length(), n),
      m,
      p.toArray(),
      new Quaternion().setFromUnitVectors(up, v.normalize()),
    );
  }
  function pipe(path: XYZ[], r: number, m: Finish) {
    const curve = new CatmullRomCurve3(path.map(point));
    add(new TubeGeometry(curve, Math.max(12, path.length * 5), r, 12, false), m);
  }
  function bolt(x: number, y: number, z: number) {
    shaft([x, y, z], [x, y + 0.005, z], 0.011, "graphite", 12);
    shaft([x, y + 0.005, z], [x, y + 0.014, z], 0.008, "polished", 6);
  }
  function coupler(x: number, y: number, z: number, r: number) {
    shaft([x, y, z - 0.045], [x, y, z + 0.045], r + 0.004, "red");
    for (const d of [-0.035, 0.035]) {
      shaft([x, y, z + d - 0.005], [x, y, z + d + 0.005], r + 0.006, "polished");
      box([x, y + r + 0.005, z + d], [0.03, 0.011, 0.016], "iron");
    }
  }
  function fan(origin: Vector3, q: Quaternion, r: number, pulley = false) {
    const rotor = new Group();
    rotor.name = pulley ? "Drive pulley" : "Compressor wheel";
    rotor.position.copy(origin);
    rotor.quaternion.copy(q);
    const spin = new Group();
    rotor.add(spin);
    rotors.push(spin);
    root.add(rotor);
    if (pulley) {
      // Keep each shaft independently animated, with one draw for all its spokes.
      const spokes = Array.from({ length: 6 }, (_, i) => {
        const spoke = new BoxGeometry(r * 0.72, r * 0.14, 0.012);
        spoke.translate(0.54 * r, 0, 0);
        spoke.rotateZ((TAU * i) / 6);
        return spoke;
      });
      const wheel = mergeGeometries(spokes);
      spokes.forEach((g) => g.dispose());
      owned.push(wheel);
      spin.add(new Mesh(wheel, mat("alloy")));
    } else {
      const xyz: number[] = [];
      for (let blade = 0; blade < 12; blade++) {
        function at(i: number, j: number) {
          const t = i / 6;
          const angle = (TAU * blade) / 12 + (0.83 * t + 0.24 * j);
          const radius = r * (0.17 + 0.82 * t);
          return [Math.cos(angle) * radius, Math.sin(angle) * radius, r * ((0.35 - 0.2 * t) * j + 0.06)];
        }
        for (let i = 0; i < 6; i++) {
          const a = at(i, 0),
            b = at(i + 1, 0),
            c = at(i + 1, 1),
            d = at(i, 1);
          xyz.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(xyz, 3));
      g.computeVertexNormals();
      owned.push(g);
      spin.add(new Mesh(g, mat("polished")));
    }
    const nut = new CylinderGeometry(r * 0.145, r * 0.22, r * 0.52, 6);
    nut.rotateX(Math.PI / 2);
    nut.translate(0, 0, r * 0.26);
    owned.push(nut);
    spin.add(new Mesh(nut, mat("brass")));
  }
  function compressor(side: number, scale: number) {
    const C = new Vector3(side * 0.349, 0.081, 0.055);
    const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.72);
    const pt = (x: number, y: number, z: number) =>
      new Vector3(x * side, y, z).multiplyScalar(scale).applyQuaternion(q).add(C);
    const local = (x: number, y: number, z: number): XYZ => pt(x, y, z).toArray();
    const disc = (z: number, end: number, r: number, m: Finish, n = 40, r2 = r) =>
      shaft(local(0, 0, z), local(0, 0, end), r * scale, m, n, r2 * scale);
    disc(-0.214, -0.13, 0.112, "iron");
    disc(-0.139, -0.09, 0.084, "graphite");
    disc(-0.103, -0.084, 0.094, "brass");
    disc(-0.086, 0.026, 0.121, "alloy");
    // Tapered spiral scroll. The tangential outlet feeds the bright charge pipe.
    const arc: XYZ[] = [];
    for (let i = 0; i <= 38; i++) {
      const a = -1.6 + (i * TAU) / 38,
        r = 0.081 + (0.036 * i) / 38;
      arc.push(local(Math.cos(a) * r, Math.sin(a) * r, 0));
    }
    arc.push(local(0.078, -0.115, 0));
    add(new TubeGeometry(new CatmullRomCurve3(arc.map(point)), 54, 0.044 * scale, 14, false), "alloy");
    disc(0.02, 0.061, 0.108, "alloy", 44, 0.086);
    disc(0.058, 0.066, 0.084, "graphite");
    const lip = new LatheGeometry(
      [
        [0.062, 0.058],
        [0.068, 0.087],
        [0.076, 0.102],
        [0.083, 0.104],
        [0.084, 0.096],
        [0.079, 0.089],
        [0.077, 0.061],
      ].map(([a, b]) => new Vector2(a * scale, b * scale)),
      48,
    );
    lip.rotateX(Math.PI / 2);
    add(lip, "polished", C.toArray(), q);
    disc(0.057, 0.063, 0.065, "black");
    fan(pt(0, 0, 0.064), q, 0.061 * scale);
    for (let i = 0; i < 8; i++) {
      const a = (TAU * i) / 8,
        x = 0.101 * Math.cos(a),
        y = 0.101 * Math.sin(a);
      shaft(local(x, y, 0.027), local(x, y, 0.043), 0.008 * scale, "iron", 6);
    }
    pipe(
      [
        local(0.062, -0.115, 0),
        [side * 0.49, 0.01, 0.036],
        [side * 0.49, 0.127, 0.159],
        [side * 0.409, 0.119, 0.248],
        [side * 0.252, 0.088, 0.259],
        [side * 0.249, 0.079, 0.162],
        [side * 0.249, 0.081, 0.025],
        [side * 0.185, 0.1, -0.094],
        [side * 0.095, 0.105, -0.115],
      ],
      0.031 * scale,
      "polished",
    );
    coupler(side * 0.249, 0.08, 0.092, 0.031 * scale);
    pipe(
      [
        local(0.054, 0.04, -0.11),
        [side * 0.41, 0.063, -0.132],
        [side * 0.399, 0.019, -0.244],
        [side * 0.318, -0.051, -0.34],
      ],
      0.009,
      "brass",
    );
    for (let i = 0; i < 3; i++)
      pipe(
        [
          [side * (0.19 + 0.04 * i), -0.109, -0.32],
          [side * (0.28 + 0.047 * i), -0.065, -0.235],
          [side * (0.31 + 0.037 * i), -0.035, -0.171],
          local((i - 1) * 0.04, -0.015, -0.185),
        ],
        0.018,
        "iron",
      );
  }
  function filter(side: number) {
    const x = 0.389 * side;
    pipe(
      [
        [0.08 * side, 0.085, -0.17],
        [x * 0.67, 0.12, -0.145],
        [x, 0.108, -0.06],
        [x, 0.092, 0.085],
      ],
      0.039,
      "polished",
    );
    coupler(x, 0.095, 0.023, 0.04);
    shaft([x, 0.091, 0.08], [x, 0.091, 0.247], 0.065, "red", 28, 0.094);
    for (let i = 0; i < 32; i++) {
      const a = (TAU * i) / 32,
        dx = Math.cos(a),
        dy = Math.sin(a);
      shaft(
        [x + 0.065 * dx, 0.091 + 0.065 * dy, 0.08],
        [x + 0.094 * dx, 0.091 + 0.094 * dy, 0.247],
        0.004,
        "iron",
        5,
      );
    }
    shaft([x, 0.091, 0.242], [x, 0.091, 0.256], 0.099, "polished");
    shaft([x, 0.091, 0.256], [x, 0.091, 0.259], 0.086, "graphite");
  }
  function blower() {
    box([0, 0.106, -0.029], [0.383, 0.176, 0.485], "graphite", 0.052);
    box([0, 0.181, -0.062], [0.34, 0.085, 0.396], "iron", 0.035);
    for (let i = -4; i <= 4; i++) box([i * 0.033, 0.225, -0.069], [0.014, 0.016, 0.337], "alloy", 0.006);
    box([0, 0.237, -0.062], [0.115, 0.01, 0.256], "red", 0.005);
    for (let j = -2; j <= 2; j++) box([0.013, 0.244, -0.061 + j * 0.036], [0.05, 0.006, 0.011], "polished");
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) bolt(s * 0.174, 0.168, -0.218 + i * 0.062);
      box([s * 0.182, 0.16, -0.032], [0.034, 0.023, 0.42], "alloy", 0.01);
    }
    shaft([0, 0.105, 0.178], [0, 0.105, 0.285], 0.069, "alloy", 32, 0.045);
    for (const y of [0.105, -0.088]) {
      shaft([0, y, 0.26], [0, y, 0.313], 0.065, "rubber", 40);
      shaft([0, y, 0.312], [0, y, 0.319], 0.06, "graphite", 40);
      add(new TorusGeometry(0.057, 0.006, 8, 36), "polished", [0, y, 0.318]);
      fan(new Vector3(0, y, 0.322), new Quaternion(), 0.056, true);
    }
    for (const s of [-1, 1]) box([s * 0.064, 0.009, 0.285], [0.007, 0.194, 0.05], "rubber");
    filter(1);
  }
  if (base !== "overlay") {
    {
      // A dark liner, side boxes, harnesses and front support fill an otherwise unmodeled bay.
      box([0, -0.315, -0.085], [1.27, 0.075, 1.12], "rubber", 0.02);
      box([0, -0.09, -0.544], [1.22, 0.398, 0.068], "graphite", 0.02);
      box([0, -0.067, 0.425], [1.076, 0.134, 0.066], "graphite", 0.016);
      for (let j = 0; j < 4; j++) box([0, -0.008, 0.4 + j * 0.014], [0.77, 0.018, 0.006], "iron");
      for (const s of [-1, 1]) {
        box([s * 0.48, -0.121, -0.136], [0.217, 0.225, 0.679], "graphite", 0.035);
        box([s * 0.457, 0.004, -0.318], [0.231, 0.109, 0.252], "iron", 0.016);
        for (let i = 0; i < 8; i++)
          box([s * 0.457, 0.061, -0.395 + i * 0.022], [0.189, 0.013, 0.011], "graphite");
        shaft([s * 0.471, 0.041, -0.145], [s * 0.471, 0.07, -0.145], 0.05, "graphite");
        shaft([s * 0.471, 0.065, -0.145], [s * 0.471, 0.079, -0.145], 0.039, "alloy");
        for (let i = 0; i < 3; i++)
          pipe(
            [
              [s * 0.143, 0.024, -0.22],
              [s * 0.215, 0.069 + i * 0.014, -0.34],
              [s * 0.304, 0.077 + i * 0.015, -0.411],
              [s * 0.418, 0.026, -0.428],
            ],
            0.009,
            "rubber",
          );
        pipe(
          [
            [s * 0.234, -0.086, 0.18],
            [s * 0.357, -0.093, 0.317],
            [s * 0.481, -0.056, 0.29],
            [s * 0.481, -0.083, 0.397],
          ],
          0.031,
          "rubber",
        );
        for (let j = 0; j < 3; j++) bolt(s * (0.386 + j * 0.056), 0, 0.43);
      }
    }
    transverse = layout?.startsWith("transverse-") ?? false;
    box([0, -0.18, -0.048], [0.59, 0.356, 0.603], "iron", 0.05);
    // Layout studies for models without a full authored engine. Keep the
    // shared lower block, belt, rails and installed induction attachments.
    const flat=layout ? layout==="F4" : /wrx|gr86/.test(vehicle);
    const six=layout ? layout==="I6" : /supra|skyline|m2-motoring/.test(vehicle);
    const inline=layout ? layout.includes("I4") || six : six || /ae86|civic|miata|hybrid|mini|fortuner|cx30|sprinter|4xe/.test(vehicle);
    if(inline){
      const n=six?6:4;
      const step=six?.085:.103;
      const length=n*step+.036;
      const color=/civic|jza80/.test(vehicle)?"red":six?"iron":"alloy";
      box([-.052,.003,-.048],[.312,.149,length+.035],"graphite",.025);
      box([-.052,.093,-.048],[.268,.072,length],color,.019);
      box([-.052,.132,-.048],[.093,.018,length-.032],"graphite",.008);
      for(let i=0;i<n;i++){
        const z=(i-(n-1)/2)*step-.048;
        pipe([[.091,.023,z],[.147,.092,z],[.21,.088,z],[.258,.012,z]],.024,"alloy");
        box([-.052,.145,z],[.061,.016,.035],"iron",.006);
        for(const x of [-.163,.056])bolt(x,.131,z);
      }
      shaft([.259,.005,-length/2-.05],[.259,.005,length/2-.05],.056,"graphite");
      pipe([[-.19,.008,.11],[-.29,.077,.1],[-.31,.03,-.21],[-.411,.008,-.25]],.032,"rubber");
      shaft([-.139,.13,.075],[-.139,.154,.075],.029,"black");
      if(layout ? layout.endsWith("-hybrid") : vehicle.includes("hybrid")){
        box([.26,.114,-.063],[.168,.068,.307],"alloy",.021);
        pipe([[.26,.12,.08],[.255,.133,.156],[.18,.056,.214]],.016,"orange");
      }
    }else if(flat){
      for(const side of [-1,1]){
        box([side*.238,-.01,-.04],[.20,.126,.45],"iron",.03);
        for(const z of [-.16,.045]){
          pipe([[side*.06,.083,z],[side*.14,.116,z],[side*.205,.025,z]],.035,"red");
          bolt(side*.3,.055,z);
        }
      }
      box([0,.088,-.078],[.286,.09,.37],"graphite",.018);
      for(let i=0;i<13;i++)box([0,.139,-.226+i*.025],[.25,.014,.012],"alloy");
    }else{
      const pairs=layout ? (layout==="V6" ? 3 : 4) : /landcruiser|land-cruiser|tacoma|wrangler|timecar/.test(vehicle)?3:4;
      const trim=/charger|corvette|camaro|gtr/.test(vehicle)?"red":"iron";
      for (const s of [-1, 1]) {
        box([s*.235,-.035,-.055],[.192,.19,.596],"graphite",.047);
        box([s*.235,.061,-.055],[.147,.018,.499],trim,.008);
        for(let i=0;i<pairs;i++){
          const z=-.24+i*.36/(pairs-1);
          pipe([[0,.024,z],[s*.12,.081,z],[s*.175,.026,z]],.035,"alloy");
          bolt(s*.29,.071,z);
        }
        for(let i=0;i<3;i++)box([s*(.219+i*.015),.078,-.064],[.008,.017,.409],"alloy");
      }
      box([0,.081,-.05],[.168,.062,.47],"graphite",.027);
      for(let i=-3;i<=3;i++)box([0,.118,-.042+i*.055],[.141,.012,.019],"iron",.004);
    }
    shaft([0, -0.095, 0.237], [0, -0.095, 0.29], 0.103, "rubber", 32);
    shaft([0, -0.095, 0.29], [0, -0.095, 0.308], 0.077, "iron", 32);
    shaft([0, -0.095, 0.308], [0, -0.095, 0.32], 0.021, "polished", 6);
    for (let i = 0; i < 8; i++) {
      const a = (TAU * i) / 8,
        x = 0.052 * Math.cos(a),
        y = -0.095 + 0.052 * Math.sin(a);
      shaft([x, y, 0.307], [x, y, 0.31], 0.015, "black", 12);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++)
        box([s * 0.187, -0.148 + i * 0.038, 0.249], [0.139, 0.012, 0.022], "graphite", 0.005);
      for (let j = 0; j < 2; j++) {
        const x = s * (0.126 + j * 0.125),
          y = -0.21 + j * 0.153;
        shaft([x, y, 0.238], [x, y, 0.286], 0.049, "rubber");
        shaft([x, y, 0.286], [x, y, 0.29], 0.04, "iron");
        shaft([x, y, 0.29], [x, y, 0.304], 0.012, "alloy", 6);
      }
      box([s * 0.123, -0.278, 0.25], [0.14, 0.052, 0.019], "graphite", 0.006);
      box([s * 0.157, -0.337, -0.03], [0.114, 0.059, 0.373], "rubber", 0.008);
      pipe(
        [
          [s * 0.135, -0.077, 0.207],
          [s * 0.2, -0.156, 0.28],
          [s * 0.264, -0.173, 0.23],
          [s * 0.304, -0.11, 0.109],
        ],
        0.015,
        "rubber",
      );
    }
  }
  transverse = false;
  if (kit === "single" || kit === "twin") {
    compressor(-1, kit === "single" ? 1.12 : 0.94);
    if (kit === "twin") compressor(1, 0.94);
    else filter(1);
    box([0, 0.104, -0.12], [0.261, 0.056, 0.095], "graphite", 0.024);
    box([0, 0.134, -0.115], [0.138, 0.012, 0.055], "red", 0.006);
    for (const s of [-1, 1]) bolt(0.092 * s, 0.128, -0.114);
  } else if (kit === "blower") blower();
  else if (intake) filter(1);
  if (intake && kit !== "factory") {
    for (const s of [-1, 1])
      pipe(
        [
          [0.1 * s, 0.01, -0.22],
          [0.23 * s, 0.106, -0.262],
          [0.42 * s, 0.078, -0.273],
          [0.485 * s, 0.03, -0.211],
        ],
        0.014,
        "red",
      );
  }
  if (cooler) {
    box([0, -0.028, 0.351], [0.732, 0.1, 0.075], "iron", 0.014);
    for (let i = 0; i < 7; i++) box([0, -0.069 + i * 0.014, 0.392], [0.68, 0.006, 0.008], "alloy");
    for (const s of [-1, 1]) box([s * 0.357, -0.03, 0.358], [0.036, 0.104, 0.091], "alloy", 0.01);
  }
  for (const [finish, list] of batches) {
    const geometry = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    owned.push(geometry);
    const mesh = new Mesh(geometry, mat(finish));
    mesh.name = "Induction · " + finish;
    root.add(mesh);
  }
  return {
    root,
    rotors,
    dispose() {
      root.removeFromParent();
      owned.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
