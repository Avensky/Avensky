import assert from "node:assert/strict";
import test from "node:test";
import { DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Raycaster, Texture, Vector3 } from "three";
import { createVarisFinishLease, createVarisKitFinish } from "../src/vehicles/tools/supra98VarisKit.ts";

test("A80 hood and hatch retain both faces through repaint and restore, with independent carbon maps", () => {
  const factory = new MeshStandardMaterial({name:"wigeon", color:0xea510e, roughness:.32, metalness:.32});
  const panel = new MeshStandardMaterial({side:DoubleSide});
  const map = new Texture(), normalMap = new Texture();
  const carbon = new MeshStandardMaterial({name:"carbon", side:DoubleSide, map, normalMap});
  const geometry = new PlaneGeometry(1,1);
  const {paint,forPart} = createVarisKitFinish(factory);
  const shell = new Mesh(geometry,forPart("selected-body-paint",panel));
  const insert = new Mesh(geometry,forPart("carbon-insert",carbon));
  const root = new Group().add(shell,insert);
  const lease = createVarisFinishLease(root);
  const check = color => {
    assert.equal(shell.material.color.getHexString(),color);
    for (const sign of [1,-1]) {
      const ray = new Raycaster(new Vector3(.1,.2,sign),new Vector3(0,0,-sign));
      assert.equal(ray.intersectObject(shell).length,1,"visible panel side " + sign);
    }
    assert.notEqual(insert.material,carbon);
    assert.equal(insert.material.map,map);
    assert.equal(insert.material.normalMap,normalMap);
    assert.ok(insert.material.color.equals(carbon.color));
  };
  try {
    assert.equal(paint,shell.material);
    assert.equal(forPart("selected-body-paint",panel),paint);
    assert.equal(paint.side,DoubleSide);
    assert.notEqual(paint,factory);
    assert.equal(paint.roughness,factory.roughness);
    assert.equal(paint.metalness,factory.metalness);
    check("ea510e");
    lease.set({color:"#1565b2",finish:"Metallic"});
    check("1565b2");
    lease.set({color:"#cc2244",finish:"Satin"});
    check("cc2244");
    lease.set();
    check("ea510e");
    assert.equal(shell.material,paint);
    assert.equal(factory.color.getHexString(),"ea510e");
  } finally {
    lease.dispose();
    for (const item of [factory,panel,carbon,map,normalMap,geometry,paint,insert.material]) item.dispose();
  }
});

test("A80 refuses a one-sided replacement panel or incomplete carbon inputs", () => {
  const source = new MeshStandardMaterial();
  const {paint,forPart} = createVarisKitFinish(source);
  const map = new Texture();
  try {
    assert.throws(()=>forPart("selected-body-paint",source),/sidedness/);
    for (const [color,normal] of [[null,map],[map,null],[map,map]]) {
      source.map=color;
      source.normalMap=normal;
      assert.throws(()=>forPart("carbon-insert",source),/carbon finish/);
    }
  } finally {
    source.dispose();
    paint.dispose();
    map.dispose();
  }
});
