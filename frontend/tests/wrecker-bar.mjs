import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, MeshStandardMaterial, SkinnedMesh } from "three";
import { mountRecoveryBar } from "../src/vehicles/tools/wreckerBar.ts";

test("both recovery bars alternate, respect reduced motion and release cleanly", () => {
  for (const [vertices, indices] of [[6528,14673],[4776,9456]]) {
    const root = new Group(), cab = new Group(), g = new BufferGeometry();
    cab.name = "towtruck_LOD0";
    g.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
    g.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
    const body = new SkinnedMesh(g, new MeshStandardMaterial({name:"Tow | crane material"}));
    body.name = "Mesh_1";
    body.getVertexPosition = (i,v) => i === 2159 ? v.set(.64356,2.07226,-.59045) : v.set(-.60817,2.07226,-.27640);
    root.add(cab.add(body));
    root.position.set(1,2,3);
    root.rotation.y = -.4;
    const bar = mountRecoveryBar(root);
    assert.ok(bar);
    assert.equal(mountRecoveryBar(root), undefined);
    const color = side => root.getObjectByName("Amber " + side).material.color.getHex();
    const steady = color("left");
    assert.equal(color("right"), steady);
    bar.update(0, false);
    const bright = color("left"), dim = color("right");
    assert.ok(bright > steady && steady > dim);
    bar.update(.7, false);
    assert.deepEqual([color("left"),color("right")], [dim,bright]);
    bar.update(1, true);
    assert.deepEqual([color("left"),color("right")], [steady,steady]);
    bar.dispose();
    bar.dispose();
    assert.equal(root.children.length, 1);
    body.position.z += .02;
    assert.equal(mountRecoveryBar(root), undefined);
  }
});
