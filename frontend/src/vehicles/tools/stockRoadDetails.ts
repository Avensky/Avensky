import { Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, Matrix4, Mesh, MeshStandardMaterial,
  Uint8BufferAttribute, Vector3, type Material, type Object3D } from "three";
import { clearLamp } from "./fleetFinish.ts";
import { removeMarkIslands, type MarkFit } from "./markIslands.ts";
import { fitMissionCabin, missionReflectors } from "./missionRoadTrim.ts";

const mission = "review-camry-stock-car-nascar-2015";
const gt = "review-supra-jza80-bomex";
const gts = "review-supra-jza80-versus";
export function hasStockProjectors(id: string) {
  return id === mission || id === gt || id === gts;
}

type Cleanup = () => void;
type LampSource = { geometry: BufferGeometry; material: Material };
const lampSources = new WeakMap<Mesh, () => LampSource | undefined>();

// A fitted bowl or pane has a regrouped index. The signal reader needs the
// original triangle order, but only while our exact split remains mounted.
export function stockLampSource(mesh: Mesh): LampSource | undefined {
  return lampSources.get(mesh)?.();
}

type Draw = [material: string, positions: number, indices: number];
const missionLights: Draw = ["camry:Vehicle_Exterior_mm_lights1", 280, 1266];
const gtLights: Draw = ["T:Toyota_SupraMKIVF1_1994LightA_Material1", 16550, 38112];
const gtsLights: Draw = ["supra:FnF_SupraMKIVF2_1994LightA_Material1", 11538, 49506];
// The GT hatch has continuous paint behind the raised oval. The second
// mirror ends at triangle 4040 in this same trim draw. Keep its offsets.
const gtHatchBadge: MarkFit = ["T:Toyota_SupraMKIVF1_1994Coloured_Material1", 24920, 82827, [
  [4040,5354,4007,4893, -.047,.047, -2.151,-2.115, -.723,-.659],
]];

// Match a single indexed primitive. Neither the lamp atlas nor the tint
// material uniquely identifies the surface that needs attention.
function match(mesh: Mesh, [name, v, i]: Draw) {
  return mesh.material instanceof MeshStandardMaterial && mesh.material.name === name &&
    mesh.geometry.getAttribute("position")?.count === v && mesh.geometry.index?.count === i &&
    mesh.geometry.groups.length === 0;
}

function vehicleMatrix(root: Object3D, mesh: Mesh) {
  mesh.updateWorldMatrix(true, false);
  const frame = mesh.matrixWorld.clone();
  if (root.parent) frame.premultiply(new Matrix4().copy(root.parent.matrixWorld).invert());
  return frame;
}

function headlamp(id: string, root: Object3D) {
  const plan = id === mission ? missionLights : id === gt ? gtLights : gtsLights;
  const candidates: Mesh[] = [];
  root.traverseVisible(m => {
    if (m instanceof Mesh && match(m, plan) && m.material.visible) candidates.push(m);
  });
  if (candidates.length !== 1) return;
  const mesh = candidates[0], matrix = vehicleMatrix(root, mesh);
  const p = mesh.geometry.getAttribute("position"), index = mesh.geometry.index!;
  const bounds = new Box3(), rear = new Box3(), v = new Vector3(), selected = new Uint8Array(p.count);
  let left = 0, right = 0, rearFaces = 0;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(matrix);
    if (id === mission ? v.y > .50 : v.y > .53 && v.z > 1.8) {
      if (!(Math.abs(v.x) > .30 && Math.abs(v.x) < .85 &&
          v.z > 1.63 && v.z < 2.15 && v.y < .75)) return;
      bounds.expandByPoint(v);
      selected[i] = v.x > 0 ? 1 : 2;
    } else if (id !== mission && v.z < -2 && v.y > .75) {
      // The rear light buckets and center stop are on the same opaque
      // atlas. Exclude the lower reflectors, plate lamps and underglow.
      rear.expandByPoint(v);
      selected[i] = 3;
    }
  }
  const expected = id === mission ? [-.8433,.5510,1.6397, .8443,.7387,2.1383] :
    id === gt ? [-.7051,.5401,1.8288, .7051,.6850,2.1276] : [-.7094,.5447,1.8306, .7094,.6936,2.1362];
  if ([...bounds.min.toArray(), ...bounds.max.toArray()].some((n, i) => Math.abs(n-expected[i]) > .001)) return;
  if (id !== mission) {
    const tail = id === gt ? [-.6323,.7657,-2.1945, .6323,.9537,-2.0226] :
      [-.6477,.7723,-2.1897, .6477,.9790,-2.0412];
    if ([...rear.min.toArray(), ...rear.max.toArray()].some((n, i) => Math.abs(n-tail[i]) > .001)) return;
  }
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    const side = selected[a];
    if (side === undefined || side !== selected[b] || side !== selected[c]) return;
    if (!side) continue;
    if (side === 1) left++;
    else if (side === 2) right++;
    else rearFaces++;
    if (id === mission) faces.push(a,b,c);
  }
  const each = id === mission ? 121 : id === gt ? 2991 : 3257;
  if (left !== each || right !== each || rearFaces !== (id === mission ? 0 : id === gt ? 4190 : 7790)) return;
  return { mesh, matrix, faces, selected, count: each * 6 + rearFaces * 3 };
}

// Only Mission needs a generated projector pair under its curved fascia.
export function measureStockProjectors(id: string, root: Object3D) {
  if (id !== mission || !headlamp(id, root)) return;
  const xyz: number[] = [], indices: number[] = [];
  for (const sign of [-1, 1]) {
    const start = xyz.length / 3;
    const x = .700, y = .64, z = 1.937, radius = .034;
    xyz.push(sign*x, y, z);
    for (let ring = 1; ring <= 3; ring++) {
      const r = radius * ring / 3;
      for (let j = 0; j < 32; j++) {
        const a = 2 * Math.PI * j / 32;
        const u = r * Math.cos(a), v = r * Math.sin(a);
        const depth = .73*u + .95*v + 8*r*r;
        xyz.push(sign*(x + u), y + v, z - depth);
        const i = start + 1 + (ring - 1) * 32 + j, next = j === 31 ? i - 31 : i + 1;
        if (ring === 1) indices.push(start, i, next);
        else indices.push(i-32, i, next, i-32, next, next-32);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("lensRole", new Uint8BufferAttribute(new Uint8Array(xyz.length / 3).fill(1), 1));
  geometry.setIndex(indices);
  return { geometry, headlights: indices.length / 3, brakes: 0 };
}

function lens() {
  const glass = new MeshStandardMaterial({ name: "Projector lens" });
  clearLamp(glass);
  glass.userData.opticalCover = true;
  glass.opacity = .06;
  return glass;
}

// Render just the selected triangles with a different finish. Retain
// existing draw order within each group and never alter the cache.
function separate(mesh: Mesh, test: (vertex: number) => boolean, count: number,
    surface: MeshStandardMaterial, undo: Cleanup[], rememberLamp = false) {
  const g = mesh.geometry, original = mesh.material as Material, index = g.index!;
  const vertices = g.getAttribute("position").count;
  const rest: number[] = [], selected: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    const inside = test(a);
    if (a >= vertices || b >= vertices || c >= vertices || inside !== test(b) || inside !== test(c)) {
      surface.dispose();
      return;
    }
    (inside ? selected : rest).push(a,b,c);
  }
  if (selected.length !== count) { surface.dispose(); return; }
  const copy = g.clone();
  copy.setIndex(rest.concat(selected));
  copy.addGroup(0, rest.length, 0);
  copy.addGroup(rest.length, selected.length, 1);
  mesh.geometry = copy;
  const pair = [original, surface];
  mesh.material = pair;
  if (rememberLamp) {
    const source = { geometry: g, material: original }, splitIndex = copy.index;
    lampSources.set(mesh, () => mesh.geometry === copy && copy.index === splitIndex && copy.groups.length === 2 &&
      mesh.material === pair && pair[0] === original && pair[1] === surface ? source : undefined);
  }
  undo.push(() => {
    if (rememberLamp) lampSources.delete(mesh);
    mesh.geometry = g;
    mesh.material = original;
    copy.dispose();
    surface.dispose();
  });
  return true;
}

function vents() {
  // The two skins of each inset already meet the hood. Give them an
  // opaque graphite backing with antialiased transverse fins, keeping
  // the front bumper and side grilles on the original alpha texture.
  const material = new MeshStandardMaterial({ name: "Solana hood vent", color: 0x333b44,
    metalness: .50, roughness: .35, side: DoubleSide });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying float blade;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n blade = position.y * 29.;");
    shader.fragmentShader = "varying float blade;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      float detail = 1. - smoothstep(.15,.48,fwidth(blade));
      float pitch = fract(blade);
      float crest = smoothstep(.48,.76,pitch)*(1.-smoothstep(.76,.98,pitch));
      diffuseColor.rgb *= mix(.68,.14 + 1.38*crest,detail);`);
  };
  return material;
}

function solanaTrim(id: string, root: Object3D, undo: Cleanup[]) {
  const s = id === gts;
  const meshes: Mesh[] = [];
  root.traverse(node => { if (node instanceof Mesh) meshes.push(node); });
  for (const mesh of meshes) {
    if (!s) {
      const restore = removeMarkIslands(mesh, gtHatchBadge, "preserve");
      if (restore) undo.push(restore);
    }
    if (!s && match(mesh, ["T:Toyota_SupraMKIVF1_1994Window_Material1", 3036, 11520])) {
      // High stop, plate/marker/bumper covers and both end clusters.
      // The actual amber and red lenses use separate colored materials.
      separate(mesh, v => (v >= 285 && v < 443) || (v >= 659 && v < 1241) || v >= 1407,
        9216, lens(), undo, true);
    } else if (s && match(mesh, ["Glass_light", 1992, 8184])) {
      // Keep the original plate lights between the headlights and high stop.
      separate(mesh, v => v < 1872 || v >= 1944, 7836, lens(), undo, true);
    } else if (!s && match(mesh, ["T:Toyota_SupraMKIVF1_1994Grille1A_Material1", 388, 1224])) {
      separate(mesh, v => v < 268, 864, vents(), undo);
    } else if (s && match(mesh, ["supra:FnF_SupraMKIVF2_1994GrilleAlpha1A_Material1", 507, 1614])) {
      separate(mesh, v => v >= 95 && v < 219 || v >= 347, 930, vents(), undo);
    } else if (s && match(mesh, ["Glas_R", 708, 3474])) {
      // Only the first 644 vertices are the large engine window. Give
      // it the same re-paintable paint slot as the adjacent hood.
      const paint = meshes.find(m => match(m, ["supra:FnF_SupraMKIVF2_1994Paint_Material1", 30719, 119745]));
      if (!paint) continue;
      const source = mesh.geometry, indices = source.index!;
      let valid = true;
      for (let i = 0; i < indices.count; i++) {
        if ((i < 3282) !== (indices.getX(i) < 644)) valid = false;
      }
      if (!valid) continue;
      const insert = source.clone(), trim = source.clone();
      insert.setDrawRange(0, 3282);
      trim.setDrawRange(3282, 192);
      const cap = new Mesh(insert, paint.material);
      cap.name = "Solana painted hood insert";
      mesh.geometry = trim;
      mesh.add(cap);
      undo.push(() => {
        mesh.remove(cap);
        mesh.geometry = source;
        trim.dispose();
        insert.dispose();
      });
    }
  }
}

export function fitStockRoadDetails(id: string, root: Object3D) {
  if (!hasStockProjectors(id)) return;
  const undo: Cleanup[] = [];
  const lamp = headlamp(id, root);
  if (lamp) {
    const { mesh, faces, matrix, selected, count } = lamp;
    if (id === mission) {
      const reflectors = missionReflectors(mesh.geometry, faces, matrix);
      if (separate(mesh, v => !!selected[v], count, lens(), undo)) {
        root.add(reflectors);
        undo.push(() => root.remove(reflectors));
      }
      undo.push(() => { reflectors.geometry.dispose(); reflectors.material.dispose(); });
    } else {
      const bowl = (mesh.material as MeshStandardMaterial).clone();
      bowl.transparent = false;
      bowl.opacity = 1;
      bowl.alphaTest = 0;
      bowl.depthWrite = true;
      bowl.side = DoubleSide;
      bowl.userData.opticalInsert = true;
      separate(mesh, v => !!selected[v], count, bowl, undo, true);
    }
  }
  if (id === mission) fitMissionCabin(root, undo);
  else solanaTrim(id, root, undo);
  return () => { for (const restore of undo.splice(0).reverse()) restore(); };
}
