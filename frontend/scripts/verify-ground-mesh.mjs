// Read offline street-tool terrain through the same Three and Rapier libraries used in game.
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {Raycaster, Vector3} from "three";
import RAPIER from "@dimforge/rapier3d-compat";

const input = process.argv[2];
if (!input) throw Error("Pass a ground_mesh.py .glb file.");
const bytes = await readFile(input);
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength), "");
const report = gltf.parser.json.asset.extras?.groundMesh;
if (!report || !Number.isSafeInteger(report.meshTriangles)) throw Error("Expected an Avensky ground mesh.");
const gridFile = process.argv[3], source = gridFile && await readFile(gridFile);
if (source && createHash("sha256").update(source).digest("hex") !== report.gridSha256)
  throw Error("Grid digest differs from the compiled source.");
const grid = source && JSON.parse(source);
function groundAt(patch, x, z) {
  const u=(x-patch.x)/patch.step, v=(z-patch.z)/patch.step;
  const i=Math.floor(u), j=Math.floor(v), fx=u-i, fz=v-j;
  const [nw,ne]=patch.rows[j].slice(i,i+2), [sw,se]=patch.rows[j+1].slice(i,i+2);
  if ([nw,ne,sw,se].includes(-32768)) throw Error("Unexpected ground above a hole");
  return (fx+fz<=1 ? nw*(1-fx-fz)+fx*ne+fz*sw :
    se*(fx+fz-1)+(1-fz)*ne+(1-fx)*sw) / report.unitsPerMetre;
}
const down = new Vector3(0,-1,0);
await RAPIER.init();

let faces = 0, samples = 0, maxDifferenceM = 0, maxSourceDifferenceM = 0;
const witnesses = {};
gltf.scene.updateMatrixWorld(true);
gltf.scene.traverse(mesh => {
  if (!mesh.isMesh) return;
  const pos = mesh.geometry.getAttribute("position"), index = mesh.geometry.index;
  if (mesh.geometry.attributes.skinIndex || !index || pos.itemSize !== 3 || index.count % 3)
    throw Error("Invalid ground primitive.");
  const origin = mesh.getWorldPosition(new Vector3());
  // Compiled patches carry a pure translation, so fixed trimesh and drawn mesh
  // can reference exactly the same local vertex and index values.
  const world = new RAPIER.World({x:0,y:0,z:0});
  try {
    const desc = RAPIER.ColliderDesc.trimesh(pos.array, Uint32Array.from(index.array))
      .setTranslation(origin.x, origin.y, origin.z);
    world.createCollider(desc);
    world.updateSceneQueries();
    const count = index.count/3;
    faces += count;
    // Stratify across the complete primitive, including the first and last triangle.
    const probes = Math.min(count,32);
    const indices = new Set(Array.from({length:probes}, (_,i) =>
      Math.round(i*(count-1)/Math.max(1,probes-1))));
    const {sourcePatch, witnesses:marked} = mesh.geometry.userData;
    for (const idx of Object.values(marked)) indices.add(idx);
    for (const tri of indices) {
      const center = new Vector3();
      for (let j=0; j<3; j++) {
        const k=index.getX(3*tri+j);
        center.x+=pos.getX(k)/3; center.y+=pos.getY(k)/3; center.z+=pos.getZ(k)/3;
      }
      center.add(origin);
      const at = new Vector3(center.x,center.y+2,center.z);
      const hit = world.castRay(new RAPIER.Ray(at,down), 4, true);
      const visible = new Raycaster(at,down,0,4).intersectObject(mesh,false)[0];
      if (!hit || !visible) throw Error("Missing render or collision surface on triangle "+tri);
      const error = Math.max(Math.abs(visible.distance-hit.toi),Math.abs(visible.point.y-center.y));
      if (error>0.01) throw Error("Ground contact exceeds 1 cm at triangle "+tri);
      maxDifferenceM = Math.max(maxDifferenceM,error);
      const sourceError = grid && Math.abs(visible.point.y-groundAt(grid.patches[sourcePatch],center.x,center.z));
      if (grid && sourceError > report.maxVerticalBoundM+report.maxFloatHeightRoundingM+1e-7)
        throw Error("Terrain exceeds source certificate at triangle "+tri);
      if (grid) maxSourceDifferenceM=Math.max(maxSourceDifferenceM,sourceError);
      for (const [kind,idx] of Object.entries(marked)) if (tri === idx) {
        const w=witnesses[kind]??={rayPairs:0,maxDifferenceM:0};
        w.rayPairs++; w.maxDifferenceM=Math.max(w.maxDifferenceM,error);
        if (grid) w.maxSourceDifferenceM=Math.max(w.maxSourceDifferenceM??0,sourceError);
        if (grid && kind === "hero" && sourceError > report.maxFloatHeightRoundingM+1e-7)
          throw Error("Protected ground differs from the source");
      }
      samples++;
    }
  } finally { world.free(); }
});
if (!samples || faces!==report.meshTriangles) throw Error("Mesh count mismatch.");
console.log(JSON.stringify({patches:gltf.parser.json.meshes.length,triangles:faces,rayPairs:samples,maxDifferenceM,
  ...(grid && {maxSourceDifferenceM}),witnesses}));
