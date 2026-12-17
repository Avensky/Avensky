import assert from "node:assert/strict";
import test from "node:test";
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { motorYachtGeometry } from "../src/worldBuilder/props/motorYachtGeometry.ts";
import { restaurantArrivalPaths, yachtClubLanding } from "../src/worldBuilder/generation/yachtClubLanding.ts";

test("the 40 m motor-yacht silhouette leaves the physical guest deck and both midship gates open", () => {
  const hull=yachtClubLanding(17).objects.find(o=>o.id===restaurantArrivalPaths[1].id);
  const geometry=motorYachtGeometry(), material=new MeshBasicMaterial(), mesh=new Mesh(geometry,material);
  mesh.updateMatrixWorld();
  const heightAt=(x,z)=>new Raycaster(new Vector3(x,2,z),new Vector3(0,-1,0))
    .intersectObject(mesh)[0]?.point.y;
  const deck=hull.parts[0].position[1]+hull.parts[0].size[1]/2, halfBeam=hull.parts[0].size[0]/2;
  try {
    for (const side of [-1,1]) for (const x of [.399,.428,halfBeam-.001]) {
      assert.ok(Math.abs(heightAt(side*x,0)-deck)<1e-5,"continuous level side deck to the guest boarding lip");
    }
    assert.ok(heightAt(0,0)>.47,"elevated bridge amidships");
    assert.ok(heightAt(0,-.40)<deck+.001,"uncovered aft deck");
    assert.ok(heightAt(0,-.491)<deck-.02,"transom swim platform");
    assert.equal(heightAt(.37,.38),undefined,"taper toward the stem");
    assert.ok(heightAt(0,.493)>.2,"rising foredeck");
    geometry.computeBoundingBox();
    const bounds=geometry.boundingBox;
    assert.ok(Math.abs(bounds.max.x*2-halfBeam*2)<1e-5);
    assert.ok(Math.abs((bounds.max.z-bounds.min.z)*hull.size[2]-40)<.05);
    assert.ok(geometry.getAttribute("position").count/3 < 900);
    assert.deepEqual(geometry.groups,[],"one vertex-coloured draw");
  } finally { geometry.dispose();material.dispose(); }
});
