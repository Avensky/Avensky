import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Raycaster, Vector3 } from "three";
import { mountRallyGraphics } from "../src/vehicles/tools/wrxRallyGraphics.ts";

function shell() {
  const car = new Group(), panels = new Group();
  const paint = new MeshStandardMaterial({ name:"Car Paint", color:0x123456 });
  car.add(panels);
  panels.position.y = .1;
  for (const [name,z] of [["Front_Doors",.3],["Back_Doors",-.7],["Back_Roof",-1.7],["FrontSide",1.3]]) {
    const panel = new Mesh(new BoxGeometry(1.7,.72,1), paint);
    panel.name = name;
    panel.position.set(0,.62,z);
    panels.add(panel);
  }
  const bonnet = new Mesh(new PlaneGeometry(1.5,.4), paint);
  bonnet.position.set(0,.94,1.3);
  bonnet.rotation.x = -Math.PI/2;
  bonnet.name = "Plane090";
  panels.add(bonnet);
  return car;
}

function sample(film, position, direction) {
  const origin = position.applyMatrix4(film.matrixWorld);
  const ray = new Raycaster(origin,direction.transformDirection(film.matrixWorld));
  const [{uv}] = ray.intersectObject(film);
  const {data,width,height} = film.material.map.image;
  const i = 4*(Math.floor(uv.y*height)*width + Math.floor(uv.x*width));
  return [...data.slice(i,i+4)];
}

test("the fitted WRX print faces both curbs and follows the turned garage model", () => {
  const car = shell();
  car.rotation.y = .85;
  car.position.set(3,1,-5);
  car.scale.setScalar(.75);
  const panel = car.getObjectByName("Front_Doors");
  const {material,geometry} = panel;
  const release = mountRallyGraphics(car);
  car.updateMatrixWorld(true);
  const film = car.getObjectByName("Avensky Rally 07");
  assert.equal(car.children.length,2);
  assert.equal(film.geometry.groups.length,0);
  for (const sign of [-1,1]) {
    const side = (z,y) => sample(film,new Vector3(2*sign,y,z),new Vector3(-sign,0,0));
    // The left stroke of the zero is ivory. The seven reads gold on the right.
    assert.deepEqual(side(.31+sign*.18,.67),[255,250,229,255]);
    assert.deepEqual(side(.31-sign*.15,.78),[255,183,49,255]);
    assert.equal(side(1,.69)[3],0, "fender badge stays clear");
    assert.equal(side(.3,1)[3],0, "paint above the number stays clear");
  }
  assert.deepEqual(sample(film,new Vector3(0,2,1.4),new Vector3(0,-1,0)),[255,183,49,255]);
  const disposed = [];
  for (const item of [film.geometry,film.material,film.material.map,material,geometry])
    item.addEventListener("dispose", () => disposed.push(item));
  release();
  release();
  assert.equal(car.children.length,1);
  assert.deepEqual(disposed,[film.geometry,film.material.map,film.material]);
  assert.equal(panel.material,material);
  assert.equal(panel.geometry,geometry);
  assert.equal(material.color.getHex(),0x123456);
});

test("the rally print requires all named paint surfaces before adding anything", () => {
  const car = shell();
  car.getObjectByName("Plane090").material = new MeshStandardMaterial({ name:"Window Glass" });
  assert.equal(mountRallyGraphics(car),undefined);
  assert.equal(car.children.length,1);
  car.getObjectByName("Front_Doors").removeFromParent();
  assert.equal(mountRallyGraphics(car),undefined);
  assert.equal(car.children.length,1);
});
