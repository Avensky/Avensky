// Regenerate the Times Square fit with Node 24 and the installed frontend dependencies.
// node scripts/build-times-square-colliders.mjs [--check] [path/to/city_time_square.glb]
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Box3, Vector3 } from "../frontend/node_modules/three/build/three.core.js";
import { GLTFLoader } from "../frontend/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptSimplifier } from "../frontend/node_modules/meshoptimizer/meshopt_simplifier.module.js";
import { buildingRole } from "../frontend/src/worldBuilder/models/modelRoles.ts";
import { readChunks, writeGlb } from "./lib/glb-components.mjs";

const url = "/models/world/city_time_square.glb";
const sha256 = "f7436052ac69ffb0fb78c6b95f3b85f5d1abb9b060948b537f7c8b1b07645ff9";
const input = process.argv.slice(2).find(arg => arg !== "--check") ?? fileURLToPath(new URL("../frontend/public" + url, import.meta.url));
const output = new URL("../avenlab-server/src/assets/models/times-square.json", import.meta.url);
const bytes = readFileSync(input);
if (createHash("sha256").update(bytes).digest("hex") !== sha256) throw Error("Fetch the catalogued Times Square GLB with Git LFS before running the fit.");
const chunks = readChunks(bytes), document = JSON.parse(chunks[0].data);
const credit = document.asset.extras;

// Geometry-only decode. All source transforms, indices and vertex positions
// stay intact; there is no reason for this offline job to decode texture images.
for (const mesh of document.meshes) for (const primitive of mesh.primitives) delete primitive.material;
delete document.images;
delete document.textures;
delete document.materials;
const geometryGlb = writeGlb(document, chunks.slice(1));
const gltf = await new GLTFLoader().parseAsync(geometryGlb.buffer.slice(geometryGlb.byteOffset, geometryGlb.byteOffset + geometryGlb.byteLength), "");
await MeshoptSimplifier.ready;
const sceneBounds = new Box3().setFromObject(gltf.scene, true);
const origin = sceneBounds.getCenter(new Vector3());
origin.y = sceneBounds.min.y;
const scale = 8.5;
const rawSize = sceneBounds.getSize(new Vector3());
const decimal = (v, precision = 3) => Number(v.toFixed(precision));
const meters = vector => vector.toArray().map(n => decimal(n));

// Explicit membership for the named secondary facades and glazing. Object028
// belongs to the street-furniture mesh, not an architectural frontage.
const secondaryShells = {
  Object009: "10", Object010: "01", Object011: "03-island", Object012: "09",
  Object013: "09-annex", Object014: "08", Object015: "02", Object016: "07",
  Object017: "06", Object018: "05", Object019: "03", Object021: "04",
  Object025: "02", Object026: "01", Object029: "03",
};
const central = new Set(["05", "06", "08", "09-annex", "03-island"]);
function structuralGroup(parent, x, z) {
  const name = parent.split("_")[0];
  if (name === "asphalt") return "surface-asphalt";
  if (name === "Object008") return "surface-sidewalks";
  let code = /^building(\d+)$/.exec(name)?.[1] ?? secondaryShells[name];
  if (!code) return;
  // The two disjoint 09 shells straddle the boulevard. The 03 island is
  // separated from its outer block by both a cross street and a main avenue.
  if (code === "09" && z > 0) code = "09-annex";
  if (code === "03" && z > 145) code = "03-island";
  return (central.has(code) ? "central" : x < 0 ? "west" : "east") + "-" + code;
}

const groups = new Map();
gltf.scene.traverse(mesh => {
  if (!mesh.isMesh) return;
  const name = mesh.parent.userData.name ?? mesh.parent.name;
  const position = mesh.geometry.getAttribute("position");
  const points = Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).sub(origin).multiplyScalar(scale));
  const index = mesh.geometry.index.array;
  const mirrored = mesh.matrixWorld.determinant() < 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = points[index[i]], b = points[index[i + (mirrored ? 2 : 1)]], c = points[index[i + (mirrored ? 1 : 2)]];
    const key = structuralGroup(name, (a.x+b.x+c.x)/3, (a.z+b.z+c.z)/3);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, { bounds: new Box3(), faces: [], sourceNodes: new Set() });
    const group = groups.get(key);
    group.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    group.faces.push([a,b,c, name.includes("_glass_")]);
    group.sourceNodes.add(name);
  }
});

const assets = [], placements = [], buildings = [];
const u = new Vector3(), v = new Vector3();
for (const [key, { bounds, faces, sourceNodes }] of [...groups].sort(([a],[b]) => a.localeCompare(b, "en"))) {
  const id = "times-square-" + key, surface = key.startsWith("surface-");
  const anchor = bounds.getCenter(new Vector3());
  anchor.y = bounds.min.y;
  const point = meters(anchor);
  // The layout schema needs a positive size on Y even for flat asphalt. Its
  // collision vertices retain the measured elevation instead of filling a slab.
  const size = meters(bounds.getSize(new Vector3())).map(value => Math.max(.02, value));
  const points = [], indices = [], lookup = new Map();
  // A narrow strip can be the only face across a tower's facade. Accumulate
  // coplanar surface area across material seams before filtering small details.
  // Plane keys are used for membership only. Coordinates stay on the source.
  const planeArea = new Map();
  for (const face of faces) {
    const [a,b,c] = face;
    const normal = u.subVectors(b,a).cross(v.subVectors(c,a));
    const twiceArea = normal.length();
    if (twiceArea <= .00001) continue;
    normal.divideScalar(twiceArea);
    if (normal.x < -.001 || (Math.abs(normal.x)<.001 && normal.z<0)) normal.negate();
    const plane = [normal.x,normal.y,normal.z].map(value => Math.round(value*500)).join(",") + ":" + Math.round(normal.dot(a)*20);
    planeArea.set(plane, (planeArea.get(plane) ?? 0) + twiceArea/2);
    face.push(plane);
  }
  for (const [a,b,c,glass,plane] of faces) {
    const twiceArea = u.subVectors(b,a).cross(v.subVectors(c,a)).length();
    const extreme = [a,b,c].some(p => Math.abs(p.y-bounds.max.y) < .00001 || Math.abs(p.y-bounds.min.y) < .00001);
    const facade = Math.abs(u.y/twiceArea) < .7 && planeArea.get(plane) > 30;
    // Always keep road/curb surfaces, glazing, the driving-height band,
    // continuous structural planes and triangles carrying the surveyed top/base.
    // Remaining elevated ornamental faces below 0.4 m² may be discarded.
    const ornament = !surface && !glass && !extreme && !facade
      && Math.min(a.y, b.y, c.y) > 5 && twiceArea < .8;
    if (twiceArea < .00001 || ornament) continue;
    for (const p of [a,b,c]) {
      const local = p.toArray().map((n,axis) => decimal(n - point[axis]));
      const key = local.join(",");
      if (!lookup.has(key)) { lookup.set(key, points.length); points.push(local); }
      indices.push(lookup.get(key));
    }
  }
  // Simplify the complete welded shell before partitioning by surface role.
  // Splitting walls from ledges first makes every sill an artificial border.
  const positions = new Float32Array(points.flat());
  const sourceIndices = new Uint32Array(indices);
  const target = 3 * Math.max(1, Math.floor(indices.length / 3 * .012));
  const fitted = surface ? sourceIndices
    : MeshoptSimplifier.simplify(sourceIndices, positions, 3, target, .035, ["ErrorAbsolute"])[0];
  const roles = new Map();
  for (let i = 0; i < fitted.length; i += 3) {
    const [ia,ib,ic] = fitted.subarray(i,i+3);
    const a = points[ia], b = points[ib], c = points[ic];
    const normal = u.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).cross(v.set(c[0]-a[0],c[1]-a[1],c[2]-a[2]));
    if (normal.lengthSq() < 1e-10) continue;
    const ny = normal.normalize().y;
    const role = surface ? Math.abs(ny) < .65 ? "walls" : "floor"
      : buildingRole((a[1]+b[1]+c[1])/3, 0, size[1], ny);
    if (!roles.has(role)) roles.set(role, {role, vertices:[], indices:[], keys:new Map()});
    const mesh = roles.get(role);
    mesh.indices.push([ia,ib,ic].map(index => {
      if (!mesh.keys.has(index)) { mesh.keys.set(index, mesh.vertices.length); mesh.vertices.push(points[index]); }
      return mesh.keys.get(index);
    }));
  }
  const colliders = [...roles.values()].map(({role, vertices, indices}) => ({role, vertices, indices}));
  const [side,number,suffix] = key.split("-");
  const label = surface ? key.endsWith("asphalt") ? "Times Square asphalt" : "Times Square sidewalks and curbs"
    : side[0].toUpperCase()+side.slice(1)+" building "+number+(suffix ? " "+suffix : "");
  if (!surface) buildings.push({id,label,min:meters(bounds.min),max:meters(bounds.max),sourceNodes:[...sourceNodes].sort()});
  placements.push({asset:id,position:point});
  assets.push({id,label,category:surface ? "roads":"buildings",collection:"Times Square",source:url,
    description:surface ? "Measured street surface" : "Measured facade and ledges",
    lods:[{lod:0,url:"local:"+id,sha256}],source_scale:scale,
    origin:anchor.clone().addScaledVector(origin,scale).toArray().map(n => decimal(n)),size,
    bounds:{min:meters(bounds.min.clone().sub(anchor)),max:meters(bounds.max.clone().sub(anchor))},
    ...(key === "surface-asphalt" ? {pavement:true}:{}),colliders});
}
if (buildings.length !== 19 || assets.length !== 21) throw Error("Unexpected source parcel membership.");
const catalog = {format:"avenlab-placement-catalog",version:1,
  source:{url,sha256,scale,origin:origin.toArray(),rawSize:rawSize.toArray(),size:rawSize.clone().multiplyScalar(scale).toArray(),
    title:credit.title,author:credit.author,license:credit.license,listing:credit.source},
  streetY:0, buildings,placements,assets};
const encoded = JSON.stringify(catalog)+"\n";
if (process.argv.includes("--check")) {
  if (readFileSync(output,"utf8") !== encoded) throw Error("Times Square collider fit is stale. Regenerate it.");
} else writeFileSync(output,encoded);
console.log(buildings.length,"buildings,", assets.length-buildings.length,"street surfaces,",
  assets.reduce((n,asset) => n + asset.colliders.reduce((m,mesh) => m+mesh.indices.length,0),0), "triangles");
