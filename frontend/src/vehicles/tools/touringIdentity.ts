import { removeMarkIslands, type MarkFit } from "./markIslands.ts";
import { indexFingerprint } from "../damage/roadPartSlices.ts";
import { repairBadgeSockets } from "./badgeRepairs.ts";
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";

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

// Some marks also appear in the baked occlusion atlas. Fill only those
// texels with the adjacent trim's shade, retaining the vehicle colour.
function clearImprint(mesh: Mesh, condition: string, shade: number, fade = "1.") {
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
          if (${condition}) diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * ${shade.toFixed(3)}, ${fade});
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

// The XV70 lid has a raised boss under the removable oval. Reconstruct the
// crown from the two clean longitudinal sections 93 mm either side of centre.
// Each station is height, depth and depth slope, in the exported local frame.
const lidProfile = [
  [-236,501.5,-.134],[-221,499,-.166],[-207,496.6,-.164],[-192,494.3,-.143],
  [-179,492.8,-.075],[-165,492.2,.019],[-150,493.3,.137],[-132,496.7,.213],[-116,500.5,.192],
] as const;

function levelCamryLid(base: BufferGeometry) {
  const copy = base.clone(), {position:p,normal:n} = copy.attributes;
  for (let i=0; i<p.count; i++) {
    const y=p.getY(i)*1000, z=p.getZ(i)*1000;
    if (p.getX(i)<.485 || y<=-236 || y>=-116 || Math.abs(z)>=93 || n.getX(i)<.7) continue;
    const j=lidProfile.findIndex(([at])=>at>=y);
    const [a,l,m]=lidProfile[j-1], [b,r,h]=lidProfile[j];
    // Cubic Hermite interpolation joins the paint tangents at each station.
    const span=b-a, t=(y-a)/span, delta=(r-l)/span;
    const u=3*delta-2*m-h, v=m+h-2*delta;
    const depth=l+span*t*(m+t*(u+t*v))+.00028*(93*93-z*z);
    const dy=m+t*(2*u+3*t*v), dz=.00056*z;
    const w=Math.min(1,(93-Math.abs(z))/10,(y+236)/5,(-116-y)/5);
    p.setX(i,(1-w)*p.getX(i)+w*depth/1000);
    const x=n.getX(i)*(1-w)+w, ny=n.getY(i)*(1-w)-w*dy, nz=n.getZ(i)*(1-w)+w*dz;
    const len=Math.hypot(x,ny,nz);
    n.setXYZ(i,x/len,ny/len,nz/len);
  }
  return copy;
}

// The factory atlas includes shadows of the removed emblems. Sample the
// clean paint next to each badge on the same UV island. Fade back to the
// unmodified atlas before the panel edge. Trial paint copies this hook.
function cleanCamryPaint(mesh: Mesh, lid: boolean) {
  const source=mesh.material, base=mesh.geometry;
  if (!(source instanceof MeshStandardMaterial) || !source.map || !base.attributes.normal ||
      !base.attributes.uv || source.userData.camryPlainPaint) return;
  // The garage later wraps the shared source for the doors. Capture the
  // original hook now or this copy will compile that lighting pass twice.
  const paint=source.clone(), prepare=source.onBeforeCompile, key=source.customProgramCacheKey();
  paint.userData.camryPlainPaint=true;
  const skin=lid ? levelCamryLid(base) : base;
  paint.customProgramCacheKey=()=>key+"-xv70-"+(lid?"lid":"sides");
  paint.onBeforeCompile=function(shader,renderer){
    prepare.call(this,shader,renderer);
    const varying="varying vec3 xvPanelMM;\n";
    shader.vertexShader=varying+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n xvPanelMM = position * 1000.;");
    const mask=lid ? `
      vec2 oval = (xvPanelMM.yz - vec2(-178.,0.))/vec2(53.,76.);
      float badge = 1. - smoothstep(1.,1.18,length(oval));
      vec2 lower = abs(xvPanelMM.yz - vec2(-483.,-377.));
      float hybrid = 1. - smoothstep(1.,1.22,max(lower.x/15.,lower.y/75.));
      float fade = max(badge,hybrid)*step(465.,xvPanelMM.x);
      vec2 cleanUV = vec2(badge > 0. ? .4066 : .1781-vMapUv.x, vMapUv.y);`
      : `
      vec2 marks = abs(xvPanelMM.xy - vec2(1337.,1554.));
      float fade = (1.-smoothstep(1.,1.2,max(marks.x/70.,marks.y/16.)))*step(870.,abs(xvPanelMM.z));
      vec2 cleanUV = vec2(xvPanelMM.z>0. ? .4433 : .1105, vMapUv.y);`;
    shader.fragmentShader=varying+shader.fragmentShader.replace("#include <map_fragment>", `
      #ifdef USE_MAP
        vec4 xvBase = diffuseColor;
      #endif
      #include <map_fragment>
      #ifdef USE_MAP
        ${mask}
        vec3 samplePaint = texture2D(map,cleanUV).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, xvBase.rgb*samplePaint, fade);
      #endif`);
  };
  mesh.geometry=skin;
  mesh.material=paint;
  return () => {
    if (mesh.geometry===skin) mesh.geometry=base;
    if (mesh.material===paint) mesh.material=source;
    if (skin!==base) skin.dispose();
    paint.dispose();
  };
}

// Continue the upper grille across the recessed badge carrier. Five shallow
// blades and a continuous backing share one draw, mounted on the original
// grille so the assembly follows the front panel in both LODs.
function camryGrille(mesh: Mesh) {
  const restore = strip(mesh,[73,1463,13],420,[[6524,6788]]);
  if (!restore) return;
  const geo = new BufferGeometry(), vertices:number[]=[], colors:number[]=[], faces:number[]=[];
  function edge(t:number, depth:number, tone:number) {
    const halfWidth=.100+.036*t;
    for (const side of [-1,0,1]) {
      vertices.push(.030+.030*t+.015*Math.abs(side)-depth,1.349+.120*t,halfWidth*side);
      colors.push(tone*.92,tone,tone*1.07);
    }
  }
  function band(lo:number, hi:number, near:number, far:number, base:number, top:number) {
    const first=vertices.length/3;
    edge(lo,near,base);
    edge(hi,far,top);
    for (let v=first;v<first+2;v++) faces.push(v,v+1,v+3,v+3,v+1,v+4);
  }
  for (let i=0;i<5;i++) {
    const t=i/5;
    band(t,t+.11,0,0,.009,.019);
    band(t+.11,t+.135,0,.007,.024,.07);
    band(t+.135,t+.17,.007,.007,.09,.13);
    band(t+.17,t+.2,.007,0,.21,.08);
  }
  geo.setAttribute("position",new BufferAttribute(new Float32Array(vertices),3));
  geo.setAttribute("color",new BufferAttribute(new Float32Array(colors),3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  const finish=new MeshStandardMaterial({name:"Graphite grille",vertexColors:true,metalness:.48,roughness:.37});
  const insert=new Mesh(geo,finish);
  insert.name="XV70 grille blades";
  mesh.add(insert);
  return () => {
    insert.removeFromParent();
    geo.dispose();
    finish.dispose();
    restore();
  };
}

// The wheel centres still carry an oval in the baked occlusion map after
// the chrome is gone. These three leaves contain only the four centre caps.
function camryHub(mesh: Mesh) {
  const count = mesh.name === "Mesh003_7" ? 2 : 1;
  const source = mesh.material, uv = mesh.geometry.attributes.uv;
  if (!matches(mesh, "Ex_Platic", 170 * count, 924 * count) || !(source instanceof MeshStandardMaterial) ||
      !source.map || !uv || uv.count !== 170 * count) return;
  for (let i = 0; i < uv.count; i++) {
    if (!(Math.abs(uv.getX(i) - .38023) < .0075 && Math.abs(uv.getY(i) - .74125) < .0075)) return;
  }
  const finish = source.clone();
  finish.map = null;
  mesh.material = finish;
  return () => {
    if (mesh.material === finish) mesh.material = source;
    finish.dispose();
  };
}

function camryDecals(mesh: Mesh, front: boolean) {
  // A final plate triangle follows the front emblem. Once the emblem is
  // stripped, the last 44 faces are the donor plate at both ends. Keep
  // the holder and sample its plain black border beneath the custom plate.
  const original = indexFingerprint(mesh.geometry) === (front ? 2055058910 : 153980438);
  const restore = front ? strip(mesh, [52,1407,58], 81, [[223,343]]) :
    strip(mesh, [507,-179,-42], 81, [[0,120]]);
  if (!restore || !original) return restore;
  const end = mesh.geometry.index!.count / 3;
  const plate = swatch(mesh, [[end - 44, end]], .65, .90);
  return () => { plate?.(); restore(); };
}

// The chrome and the six moulded inserts fill an actual opening in the
// steering wheel. Seal its perimeter with a shallow bevel in the pad's
// frame. All three draws must match before changing any of them.
const hornRim = [
  12053,12051,12110,12111,12113,12115,12118,12071,12072,12075,12077,12078,12080,12082,12084,12086,
  12089,12091,12092,12070,12068,12066,12064,12063,12062,12061,12060,12034,12059,12058,12057,12055,
];

function camryHorn(pad: Mesh) {
  const chrome = pad.parent?.getObjectByName("Mesh002_8"), plastic = pad.parent?.getObjectByName("Mesh002_11");
  if (!(chrome instanceof Mesh) || !(plastic instanceof Mesh) ||
      !matches(chrome, "In_Chrome", 17248, 82980) || !matches(plastic, "In_Plastic", 72941, 291453) ||
      indexFingerprint(pad.geometry) !== 3190903501 || indexFingerprint(chrome.geometry) !== 1234261420 ||
      indexFingerprint(plastic.geometry) !== 2294217584) return;
  const metal = strip(chrome, [2047,1661,-341], 1362, [[3391,5849],[13380,13381]]);
  if (!metal) return;
  const inlays = strip(plastic, [2052,1654,-367], 1083, [[37367,39164],[92887,92893]]);
  if (!inlays) { metal(); return; }

  const pos = pad.geometry.attributes.position, n = hornRim.length;
  const center = new Vector3(), vertex = new Vector3();
  for (const id of hornRim) center.add(vertex.fromBufferAttribute(pos, id));
  center.divideScalar(n);
  const points: number[] = [], faces: number[] = [];
  for (const id of hornRim) points.push(pos.getX(id), pos.getY(id), pos.getZ(id));
  for (const [i, id] of hornRim.entries()) {
    vertex.fromBufferAttribute(pos, id).lerp(center, .06);
    points.push(vertex.x + .0012, vertex.y + .0006, vertex.z);
    const next = (i + 1) % n;
    faces.push(i, n+i, next, next, n+i, n+next, 2*n, n+next, n+i);
  }
  points.push(center.x + .002, center.y + .001, center.z);
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  const finish = new MeshStandardMaterial({name:"Graphite horn pad", color:0x30343a, metalness:.18, roughness:.49});
  const insert = new Mesh(geo, finish);
  insert.name = "XV70 horn pad";
  pad.add(insert);
  return () => {
    insert.removeFromParent();
    geo.dispose();
    finish.dispose();
    inlays();
    metal();
  };
}

function camry(mesh: Mesh) {
  if (mesh.name === "polySurface29" || mesh.name === "polySurface61" || mesh.name === "Mesh003_7")
    return camryHub(mesh);
  if (mesh.name === "Mesh002_7" && matches(mesh, "In_Plasatic_N", 12648, 69375))
    return camryHorn(mesh);
  // Two sill wordmarks and four audio logos share the high stop's draw.
  // Sample a transparent patch without shifting the stop's index range.
  if (mesh.name === "Mesh002" && matches(mesh, "Decals", 2563, 8343) &&
      indexFingerprint(mesh.geometry) === 2215321083)
    return swatch(mesh, [[38,40],[570,572],[705,707],[744,746],[1156,1160]], .82, .745);
  if (mesh.name === "Mesh085_4" && matches(mesh, "EX_CarPaint", 9196, 40173))
    return cleanCamryPaint(mesh, true);
  if (matches(mesh, "EX_CarPaint", 44445, 223512))
    return cleanCamryPaint(mesh, false);
  if (mesh.name === "Mesh069_2" && matches(mesh, "Ex_chrome", 9005, 44550))
    return stripInside(mesh, 0, 14850, (x,y,z) =>
      x > 30 && x < 73 && y > 1352 && y < 1465 && Math.abs(z) < 84 ||
      x > 1265 && x < 1410 && y > 1538 && y < 1570 && Math.abs(z) > 883, 2978 + 2992 + 2986);
  if (mesh.name === "Mesh069_9" && matches(mesh, "Ex_blue", 316, 1656)) return hide(mesh);
  if (mesh.name === "Mesh069_11" && matches(mesh, "Ex_Plasatic_SH", 19754, 97890))
    return camryGrille(mesh);
  if (mesh.name === "Mesh069_8" && matches(mesh, "Decals", 219, 1032))
    return camryDecals(mesh, true);
  if (mesh.name === "Mesh085_8" && matches(mesh, "Decals", 105, 492))
    return camryDecals(mesh, false);
  if (mesh.name === "Mesh085_7" && matches(mesh, "Ex_chrome", 15033, 54921)) {
    const trim = stripInside(mesh, 0, 10423, (x,y,z) =>
      x > 496 && x < 518 && y > -269 && y < -246 && Math.abs(z) < 213 || // script
      x > 500 && x < 519 && y > -222 && y < -134 && Math.abs(z) < 64 || // emblem
      x > 473 && x < 499 && y > -498 && y < -469 && z > -450 && z < -305, // hybrid
      2807 + 2992 + 3416);
    if (!trim) return;
    // The lettering also leaves five dark impressions in the slanted
    // chrome strip. Fade into the baked shadows along its bevels.
    const shadow = clearImprint(mesh, "abs(p.y - .6484) < .033", .80,
      "(1. - smoothstep(.0014,.0023,abs(p.x - .7487 - .015*(p.y - .6484)))) * " +
      "(1. - smoothstep(.029,.033,abs(p.y - .6484)))");
    return () => { shadow?.(); trim(); };
  }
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

// Both texture resolutions use the same separate hood badge, split rear
// disks and centre caps. One detached trim triangle sits aft of the doors.
// Bounds use each mesh's authored local units. Keep the factory index slots
// for lamp measurements, handle geometry and both plate supports.
const sprinterMarks: [name: string, parent: string, fingerprint: number, fit: MarkFit][] = [
  ["Autre","AL_VEHICLE_FRAME",1826713162,["Autre",5737,18144,[
    [1167,1295,871,966,-29.707,-23.578,225.364,230.491,25.636,30.903],
    [3456,3457,3133,3250,-26.751,-26.641,-682.377,-681.366,-8.48,-8.408],
  ]]],
  ["Mesh004_1","Porte_1",1352073102,["Autre",400,1374,[
    [0,138,0,131,100.492,110.79,-17.127,-14.387,-28.782,-8.5],
  ]]],
  ["Mesh004","Porte_1",2624919431,["Carrosserie",715,2220,[
    [0,15,0,20,110.789,110.79,-17.127,-14.387,-28.782,-8.5],
  ]]],
  ["Mesh003_1","Porte_2",3260190322,["Autre",214,693,[
    [94,231,86,214,-104.902,-94.604,-15.573,-12.834,-28.782,-8.5],
  ]]],
  ["Mesh003","Porte_2",354208951,["Carrosserie",694,2175,[
    [710,725,0,19,-104.902,-104.901,-15.573,-12.834,-28.782,-8.5],
  ]]],
];

function cleanSprinter(root: Object3D) {
  const changes: Undo[] = [];
  const restore = () => { for (const undo of changes.splice(0)) undo(); };
  for (const [name,parent,signature,fit] of sprinterMarks) {
    const mesh = root.getObjectByName(name);
    const undo = mesh instanceof Mesh && mesh.parent?.name === parent &&
      matches(mesh,fit[0],fit[1],fit[2]) && indexFingerprint(mesh.geometry) === signature &&
      removeMarkIslands(mesh,fit,"preserve");
    // Changing only one half would leave a protruding half-badge.
    if (!undo) { restore(); return; }
    changes.push(undo);
  }
  return restore;
}

export function cleanTouringIdentity(id: string, root: Object3D) {
  if (id === "review-sprinter-2006") return cleanSprinter(root);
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
