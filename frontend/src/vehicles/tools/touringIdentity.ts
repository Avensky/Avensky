import { repairBadgeSockets } from "./badgeRepairs.ts";
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, type Object3D } from "three";

type Range = readonly [firstTriangle: number, endTriangle: number];
type Undo = () => void;

function matches(mesh: Mesh, slot: string, vertices: number, indices: number) {
  const g = mesh.geometry;
  return mesh.visible && mesh.material instanceof MeshStandardMaterial && mesh.material.name === slot &&
    !mesh.material.userData.opticalInsert && !g.groups.length && g.drawRange.start === 0 &&
    g.drawRange.count >= indices && g.attributes.position?.count === vertices && g.index?.count === indices;
}

function hide(mesh: Mesh) {
  if (mesh.children.length) return;
  mesh.visible = false;
  return () => { mesh.visible = true; };
}

// A trim draw often carries both the raised script and the part behind it.
// Verify the measured triangle islands are detached before changing the local
// index. Reuse the immutable vertex buffers and leave the cached GLB intact.
function strip(mesh: Mesh, firstPoint: readonly [number,number,number], count: number, ranges: readonly Range[]) {
  const source = mesh.geometry, p = source.attributes.position, index = source.index!;
  const v = index.getX(ranges[0][0] * 3);
  if (!(Math.hypot(p.getX(v)*1000 - firstPoint[0], p.getY(v)*1000 - firstPoint[1],
    p.getZ(v)*1000 - firstPoint[2]) <= 1)) return;
  return removeRanges(mesh, ranges, count);
}

function removeRanges(mesh: Mesh, ranges: readonly Range[], count?: number) {
  const source = mesh.geometry, p = source.attributes.position, index = source.index!;
  const selected = new Uint8Array(p.count);
  let removed = 0, unique = 0;
  for (const [first, last] of ranges) {
    for (let i = first * 3; i < last * 3; i++) {
      const id = index.getX(i);
      if (!selected[id]) { selected[id] = 1; unique++; }
      removed++;
    }
  }
  if (count !== undefined && unique !== count) return;
  const keep = index.array.slice(0, index.count - removed);
  let cursor = 0, offset = 0;
  for (const [first, last] of ranges) {
    keep.set(index.array.subarray(cursor, first * 3), offset);
    offset += first * 3 - cursor;
    cursor = last * 3;
  }
  keep.set(index.array.subarray(cursor), offset);
  for (const id of keep) if (selected[id]) return;
  const plain = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) plain.setAttribute(name, attribute);
  plain.setIndex(new BufferAttribute(keep, 1));
  mesh.geometry = plain;
  return () => {
    if (mesh.geometry === plain) mesh.geometry = source;
    plain.dispose();
  };
}

// Use a nearby unprinted swatch on the same factory atlas. This retains
// the original paint, metal and light response without adding a draw call.
function swatch(mesh: Mesh, ranges: readonly Range[], u: number, v: number) {
  const source = mesh.geometry, index = source.index!, uv = source.attributes.uv;
  if (!uv || uv.count !== source.attributes.position.count) return;
  const copy = source.clone();
  for (const [start,end] of ranges) {
    for (let i = start * 3; i < end * 3; i++) copy.attributes.uv.setXY(index.getX(i), u, v);
  }
  mesh.geometry = copy;
  return () => {
    if (mesh.geometry === copy) mesh.geometry = source;
    copy.dispose();
  };
}

const brakes = new Map([
  ["FL", [847,420]], ["FR", [855,436]], ["RL", [849,403]], ["RR", [849,367]],
]);
function palomar(mesh: Mesh) {
  const exterior = "m:MAT_Details_EXT_010";
  if (mesh.name.startsWith("mSM_Hood_") && matches(mesh, exterior, 431, 1470))
    return strip(mesh, [33,2180,-589], 89, [[338,490]]);
  if (mesh.name.startsWith("mSM_RearKit_") && matches(mesh, exterior, 482, 1518))
    return strip(mesh, [-456,-2045,-763], 343, [[0,141],[145,186],[330,482]]);
  if (mesh.name.startsWith("mSM_Interior_") && matches(mesh, exterior, 830, 1260))
    return strip(mesh, [789,268,-172], 304, [[150,302]]);
  if (mesh.name.startsWith("mSM_FrontKit_") && matches(mesh, exterior, 136, 348)) return hide(mesh);
  const brake = brakes.get(/^mSM_Brake_([FR][LR])_/.exec(mesh.name)?.[1] ?? "");
  if (brake && matches(mesh, "m:MAT_Tire_Brake_048", brake[0], 1989))
    return swatch(mesh, [[brake[1],brake[1]+16]], .2, .15);
}

function motoring(mesh: Mesh) {
  if (/^Mesh(?:113|122|131|140)$/.test(mesh.name) && matches(mesh, "rim_VB", 471, 1050))
    return swatch(mesh, [[320,350]], .5, .25);
  if (mesh.name === "bSteeringWheel5_Mesh_007_M_Interior_Max" && matches(mesh, "b:M_Interior_Max1", 517, 1347))
    return swatch(mesh, [[9,11],[413,421]], .37, .42);
}

// Separate grille and hatch ovals, model and trim letters, and four hubs on
// the VXR. Each suffix identifies one leaf of the normalized LC300 export.
const cruiserMarks = new Map<number, number[]>([
  [208,[181,303]], [209,[34,54]], [210,[86,144]], [211,[70,114]], [212,[236,624]],
  [213,[301,735]], [214,[355,891]], [215,[334,936]], [216,[123,273]], [217,[27,54]],
  [218,[285,804]], [219,[1332,5214]], [220,[170,726]], [221,[256,1116]], [222,[520,2292]],
  [223,[466,2052]], [224,[352,1560]], [225,[408,1740]], [226,[565,2481]], [227,[313,1350]],
  [228,[513,2208]], [229,[478,2106]], [230,[565,2481]], [424,[833,2952]],
  [344,[818,2952]], [355,[818,2952]], [366,[818,2952]], [397,[818,2952]],
]);
function cruiser(mesh: Mesh) {
  const fit = cruiserMarks.get(Number(/^polySurface(\d+)$/.exec(mesh.name)?.[1]));
  if (fit && matches(mesh, "Chrome", fit[0], fit[1])) return hide(mesh);
}

// The Sigma 4 has a second copy of both oval badges and the hatch script
// baked into the occlusion atlas. Fill only those texels with the adjacent
// trim's shade, keeping the vehicle's current colour and all other shading.
function clearImprint(mesh: Mesh, condition: string, shade: number) {
  const source = mesh.material;
  if (!(source instanceof MeshStandardMaterial) || !source.map || !mesh.geometry.attributes.uv) return;
  const clean = source.clone(), key = source.customProgramCacheKey(), prepare = source.onBeforeCompile;
  clean.customProgramCacheKey = () => key + "|sigma-trim-" + mesh.name;
  clean.onBeforeCompile = function(shader, renderer) {
    prepare.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      #ifdef USE_MAP
        {
          vec2 p = fract(vMapUv);
          if (${condition}) diffuseColor.rgb = diffuse * ${shade.toFixed(3)};
        }
      #endif
    `);
  };
  mesh.material = clean;
  return () => {
    if (mesh.material === clean) mesh.material = source;
    clean.dispose();
  };
}

function fortuner(mesh: Mesh) {
  if (mesh.name === "Mesh038_2" && matches(mesh, "Ext_Chrome", 7584, 36207)) {
    const trim = strip(mesh, [449,-471,-8], 5551, [[647,3450],[5486,6005],[6857,12046],[12062,12068]]);
    if (!trim) return;
    const restore = clearImprint(mesh, "p.x > .379 && p.x < .462 && p.y > .981 && p.y < .987", .28);
    return () => { restore?.(); trim(); };
  }
  if (mesh.name === "Mesh038_1" && matches(mesh, "Ext_CarPaint", 5867, 32367))
    return clearImprint(mesh, "p.x > .743 && p.x < .759 && p.y > .793 && p.y < .816", .70);
  if (mesh.name === "Mesh040" && matches(mesh, "Ext_Plastic_S", 38464, 203652))
    return clearImprint(mesh, "p.x > .924 && p.x < .971 && p.y > .007 && p.y < .038", .09);
  if (mesh.name === "Mesh040_1" && matches(mesh, "Ext_Chrome", 2254, 12222))
    return strip(mesh, [45,1492,74], 1822, [[720,4074]]);
  if (mesh.name === "Mesh111" && matches(mesh, "Ext_Plastic_S", 571, 1863) ||
      mesh.name === "Mesh111_1" && matches(mesh, "Ext_Chrome", 563, 2562)) return hide(mesh);
}

// The XV70's raised lettering shares chrome draws with the lamp bowls,
// grille and wheel hardware. Keep just the measured badge islands in scope.
// Coordinates are millimetres in each mesh's own frame, so this still works
// after a wheel is detached, the car moves or the preview rotates.
function stripInside(mesh: Mesh, first: number, end: number, inside: (x: number, y: number, z: number) => boolean,
    faces: number) {
  const { index, attributes: { position } } = mesh.geometry;
  if (!index) return;
  // The long chrome moulding passes through the script's bounding box.
  // Group the complete draw first, including interleaved triangles. A
  // connected part must fit wholly inside the measured trim before removal.
  const parent = Int32Array.from({ length: position.count }, (_,i) => i);
  function component(v: number): number {
    while (parent[v] !== v) v = parent[v] = parent[parent[v]];
    return v;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = component(index.getX(i));
    parent[component(index.getX(i+1))] = a;
    parent[component(index.getX(i+2))] = a;
  }
  const selected = new Uint8Array(position.count).fill(1);
  for (let i = 0; i < position.count; i++) {
    if (!inside(position.getX(i)*1000, position.getY(i)*1000, position.getZ(i)*1000))
      selected[component(i)] = 0;
  }
  const ranges: Range[] = [];
  let start = -1, count = 0;
  for (let i = first; i < end; i++) {
    if (selected[component(index.getX(3*i))]) {
      if (start < 0) start = i;
      count++;
    } else if (start >= 0) {
      ranges.push([start,i]);
      start = -1;
    }
  }
  if (start >= 0) ranges.push([start,end]);
  if (count !== faces) return;
  return removeRanges(mesh, ranges);
}

function camry(mesh: Mesh) {
  if (mesh.name === "Mesh069_2" && matches(mesh, "Ex_chrome", 9005, 44550))
    return stripInside(mesh, 11864, 14842, (x,y,z) =>
      x > 30 && x < 73 && y > 1352 && y < 1465 && Math.abs(z) < 84, 2978);
  if (mesh.name === "Mesh069_8" && matches(mesh, "Decals", 219, 1032))
    return strip(mesh, [52,1407,58], 81, [[223,343]]);
  // Leave the plate artwork at faces 120..163, and both plate supports.
  if (mesh.name === "Mesh085_8" && matches(mesh, "Decals", 105, 492))
    return strip(mesh, [507,-179,-42], 81, [[0,120]]);
  if (mesh.name === "Mesh085_7" && matches(mesh, "Ex_chrome", 15033, 54921))
    return stripInside(mesh, 0, 10423, (x,y,z) =>
      x > 496 && x < 518 && y > -269 && y < -246 && Math.abs(z) < 213 || // script
      x > 500 && x < 519 && y > -222 && y < -134 && Math.abs(z) < 64 || // emblem
      x > 473 && x < 499 && y > -498 && y < -469 && z > -450 && z < -305, // hybrid
      2807 + 2992 + 3416);
  if (mesh.name === "Mesh085_9" && matches(mesh, "Ex_blue", 158, 810)) return hide(mesh);
  if (mesh.name === "polySurface27" && matches(mesh, "Ex_chrome", 1568, 8436) ||
      mesh.name === "polySurface59" && matches(mesh, "Ex_chrome", 1569, 8394)) return hide(mesh);
  // Both rear hubs are in one draw with the lug nuts and valve stems.
  if (mesh.name === "Mesh003_6" && matches(mesh, "Ex_chrome", 6060, 26820))
    return stripInside(mesh, 0, 8940, (x,y,z) =>
      Math.abs(z) > 866 && Math.hypot(x - 3833, y - 1080) < 28, 5644);
}

function sierra(mesh: Mesh) {
  if (mesh.name === "chassis_carpaint003" && matches(mesh, "Material.001", 11449, 48504))
    return strip(mesh, [-34,-23,497], 212, [[13512,13639],[14665,14790],[15183,15267],[16151,16163]]);
}

const profiles = new Map<string, (mesh: Mesh) => Undo | undefined>([
  ["review-bmw-m3-e46-gtr-2005", palomar],
  ["review-bmw-m3-e46-m2-motoring", motoring],
  ["review-land-cruiser-lc300-vxr", cruiser],
  ["review-fortuner-sigma4", fortuner],
  ["review-camry-xv70-hybrid", camry],
  ["review-sierra-2500-hd-double-cab", sierra],
]);

export function cleanTouringIdentity(id: string, root: Object3D) {
  const prepare = profiles.get(id);
  if (!prepare && id !== "review-gr-supra-a91-cf") return;
  const changes: Undo[] = [];
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const undo = prepare?.(node) ?? repairBadgeSockets(id, node);
    if (undo) changes.push(undo);
  });
  if (changes.length) return () => { for (const undo of changes.splice(0)) undo(); };
}
