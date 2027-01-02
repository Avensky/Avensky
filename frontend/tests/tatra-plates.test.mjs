import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { MeshBVH, acceleratedRaycast } from "three-mesh-bvh";
import { PlaneGeometry, Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { trialPlateMounts } from "../src/vehicles/cosmetics/trialPlateFit.ts";
import { prepareTatraBed, showTatraBed } from "../src/vehicles/tatraBed.ts";

const file = process.env.AVENSKY_TATRA_GLB;
test("both Tatra registrations cover the donor lettering and clear the entire tip cycle", {skip: !file}, async () => {
  const {scene} = await loadVehicleGeometry(await readFile(file));
  const bed = prepareTatraBed(scene);
  const shell = scene.getObjectByName("Object_4");
  const mounts = trialPlateMounts(scene,"stage-tatra-815");
  assert.deepEqual(mounts.map(({face}) => Math.sign(face.z)).sort(),[-1,1]);
  const meshes = [];
  scene.traverse(m => {
    if (!m.isMesh || m === bed.load) return;
    m.geometry.boundsTree = new MeshBVH(m.geometry,{indirect:true});
    m.raycast = acceleratedRaycast;
    meshes.push(m);
  });
  const ray = new Raycaster();
  ray.firstHitOnly = true;
  for (const {host,face} of mounts) {
    assert.equal(host,shell);
    const {x,y,z,width,height,slope} = face;
    const side = Math.sign(z);
    const point = (dx,dy) => new Vector3(x+dx,y+dy,z+slope*dy+(face.lateralSlope ?? 0)*dx).multiplyScalar(.001);
    for (const t of side > 0 ? [19003,19004] : [19017,19018]) {
      for (const j of [0,1,2]) {
        const i = host.geometry.index.getX(3*t+j);
        const v = new Vector3().fromBufferAttribute(host.geometry.attributes.position,i).multiplyScalar(1000);
        assert.ok(Math.abs(v.x-x) < width/2 && Math.abs(v.y-y) < height/2);
      }
    }
    const plate = new PlaneGeometry(width,height), p = plate.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i,...point(side*p.getX(i),p.getY(i)).toArray());
    const tree = new MeshBVH(plate,{indirect:true});
    ray.ray.direction.set(0,0,-side);
    for (let step = 0; step <= 78; step++) {
      showTatraBed(bed,step/100,step < 55 ? 9.38 : 0,1);
      scene.updateMatrixWorld(true);
      for (const m of meshes) assert.equal(tree.intersectsGeometry(m.geometry,m.matrixWorld),false,m.name);
      for (let j = -4; j <= 4; j++) for (let i = -8; i <= 8; i++) {
        const v = point(i*width/16,j*height/8);
        ray.ray.origin.set(v.x,v.y,side*6);
        const hit = ray.intersectObjects(meshes,false)[0];
        assert.ok(hit?.object === host);
        const spacing = side*(v.z-hit.point.z);
        assert.ok(spacing > .001 && spacing < .016);
      }
    }
    plate.dispose();
  }
});
