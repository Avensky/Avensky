import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, SkinnedMesh } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

test("driver preparation selects the equipped head without taking scene ownership", async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error" });
  try {
    const { createDriverViewMask, prepareLocalHeroSeat } = await vite.ssrLoadModule("/src/vehicles/drivers/localHeroSeat.ts");
    const { readDriverHeadView, registerDriverHeadView, withDriverHeadVisible } = await vite.ssrLoadModule("/src/vehicles/drivers/driverEye.ts");

    function rig() {
      const parent = new Group(), root = new Group(), fitted = new Group(), faceGroup = new Group();
      parent.add(root); root.add(faceGroup, fitted);
      faceGroup.name = "HEAD_FACE4"; fitted.name = "equipped-custom-style";
      const geometry = new BoxGeometry(), materials = [], disposals = [];
      geometry.addEventListener("dispose", () => disposals.push(geometry));
      const mesh = (name, materialName = "MAT_ClothUpper", skinned = false) => {
        const material = new MeshStandardMaterial({ name: materialName });
        material.addEventListener("dispose", () => disposals.push(material)); materials.push(material);
        const object = skinned ? new SkinnedMesh(geometry, material) : new Mesh(geometry, material);
        object.name = name;
        return object;
      };
      const face = mesh("face-surface", "MAT_SkinFace", true);
      const cornea = mesh("eye-surface", "MAT_Cornea");
      const style = mesh("unnamed-style-surface", "MAT_OpaqueStyle", true);
      const tearline = mesh("tearline", "MAT_Cornea");
      tearline.material.transparent = true; tearline.material.opacity = 0;
      faceGroup.add(face, cornea, tearline); fitted.add(style);
      const body = mesh("BODY_OUTFIT_CUT"), hiddenStyle = mesh("HAIR_UNEQUIPPED", "MAT_Hair");
      hiddenStyle.visible = false;
      const hiddenParent = new Group(); hiddenParent.visible = false;
      hiddenParent.add(mesh("HAIR_OTHER_WARDROBE", "MAT_Hair"));
      const hat = new Group(); hat.name = "ACC_HAT"; hat.visible = false;
      const hatSurface = mesh("hat-surface"); hat.add(hatSurface);
      const disabled = mesh("HAIR_DISABLED", "MAT_Hair"); disabled.material.visible = false;
      const mixed = mesh("mixed-head-surface", "MAT_Cornea");
      const visibleMaterial = new MeshStandardMaterial({ name: "MAT_Eye" });
      visibleMaterial.addEventListener("dispose", () => disposals.push(visibleMaterial)); materials.push(visibleMaterial);
      mixed.material.visible = false; mixed.material = [mixed.material, visibleMaterial];
      root.add(body, hiddenStyle, hiddenParent, hat, disabled, mixed);
      const view = createDriverViewMask(root, fitted);
      return { parent, root, fitted, face, cornea, style, tearline, hat, hatSurface, disabled, mixed, view,
        expected: [face, cornea, tearline, style, mixed], disposals,
        dispose() { view.restore(); geometry.dispose(); materials.forEach(material => material.dispose()); } };
    }
    function selection(actual, expected) {
      assert.deepEqual(actual.map(mesh => mesh.uuid), expected.map(mesh => mesh.uuid));
      actual.forEach((mesh, index) => assert.equal(mesh, expected[index], "return the original draw object"));
      assert.equal(new Set(actual).size, actual.length, "nested mask matches do not duplicate a draw");
    }
    function unchanged(root) {
      const before = [];
      root.traverse(object => before.push({ object, parent: object.parent, children: [...object.children],
        visible: object.visible, geometry: object.geometry, material: object.material, skeleton: object.skeleton,
        position: object.position.toArray(), quaternion: object.quaternion.toArray(), scale: object.scale.toArray() }));
      return () => {
        for (const saved of before) {
          const object = saved.object;
          for (const key of ["parent", "visible", "geometry", "material", "skeleton"])
            assert.equal(object[key], saved[key], "selection preserves " + key);
          assert.deepEqual(object.children, saved.children);
          for (const key of ["position", "quaternion", "scale"]) assert.deepEqual(object[key].toArray(), saved[key]);
        }
      };
    }

    await t.test("selects visible masked surfaces and fitted descendants without changing the mask or mirror", () => {
      const actor = rig();
      try {
        selection(actor.view.meshes(), actor.expected);
        actor.view.update(true);
        assert.equal(actor.face.visible, false); assert.equal(actor.fitted.visible, false);
        const preserved = unchanged(actor.parent);
        selection(actor.view.meshes(), actor.expected); preserved();
        const marker = {};
        assert.equal(actor.view.withHeadVisible(() => {
          const mirrorState = unchanged(actor.parent);
          assert.equal(actor.face.visible, true); assert.equal(actor.fitted.visible, true);
          selection(actor.view.meshes(), actor.expected); mirrorState();
          return marker;
        }), marker);
        preserved();
        assert.equal(actor.disposals.length, 0, "selection owns no geometry, material or skeleton");
      } finally { actor.dispose(); }
    });

    await t.test("respects hidden ancestors, live material visibility, and refreshed authored selections", () => {
      const actor = rig();
      try {
        actor.view.update(true);
        actor.parent.visible = false; selection(actor.view.meshes(), []);
        actor.parent.visible = true;
        actor.root.visible = false; selection(actor.view.meshes(), []);
        actor.root.visible = true;
        actor.style.visible = false;
        selection(actor.view.meshes(), actor.expected.filter(mesh => mesh !== actor.style));
        actor.style.visible = true;
        actor.disabled.material.visible = true;
        selection(actor.view.meshes(), [...actor.expected.slice(0, 4), actor.disabled, actor.mixed]);
        actor.view.update(false); actor.hat.visible = true; actor.view.update(true);
        selection(actor.view.meshes(), [...actor.expected.slice(0, 4), actor.hatSurface, actor.disabled, actor.mixed]);
        assert.equal(actor.hat.visible, false, "the newly equipped hat stays masked in first person");
        assert.equal(actor.disposals.length, 0);
      } finally { actor.dispose(); }
    });

    await t.test("registration identity survives same-callback replacement and stale cleanup", () => {
      const actor = rig(), replacement = rig();
      const actorId = "head-preparation-replacement";
      let releaseFirst, releaseSecond;
      try {
        actor.view.update(true); replacement.view.update(true);
        const render = callback => replacement.view.withHeadVisible(callback);
        releaseFirst = registerDriverHeadView(actorId, render, actor.view.meshes);
        const first = readDriverHeadView(actorId);
        assert.equal(readDriverHeadView(actorId), first);
        releaseSecond = registerDriverHeadView(actorId, render, replacement.view.meshes);
        const current = readDriverHeadView(actorId);
        assert.notEqual(current, first, "a reused mirror callback must still replace the preparation owner");
        releaseFirst(); assert.equal(readDriverHeadView(actorId), current);
        selection(current.meshes(), replacement.expected);
        const marker = {}, failure = new Error("mirror failed");
        assert.equal(withDriverHeadVisible(actorId, () => {
          assert.equal(replacement.face.visible, true);
          selection(current.meshes(), replacement.expected);
          assert.equal(replacement.face.visible, true, "selection cannot remask a running mirror");
          return marker;
        }), marker);
        assert.equal(replacement.face.visible, false);
        assert.throws(() => withDriverHeadVisible(actorId, () => { throw failure; }), error => error === failure);
        assert.equal(replacement.face.visible, false);
        releaseSecond(); assert.equal(readDriverHeadView(actorId), undefined);
        let calls = 0;
        assert.equal(withDriverHeadVisible(actorId, () => { calls++; return marker; }), marker);
        assert.equal(calls, 1);
      } finally { releaseFirst?.(); releaseSecond?.(); actor.dispose(); replacement.dispose(); }
    });

    await t.test("the actual seated rig publishes its selected head and releases it on exit", async () => {
      const { scene: root } = await new GLTFLoader().parseAsync(
        await readFile(new URL("./fixtures/villager-female-rig.json", import.meta.url), "utf8"), "");
      root.name = "garage-villager-female";
      const frame = new Group(); frame.add(root);
      const geometry = new BoxGeometry(), material = new MeshStandardMaterial({ name: "MAT_SkinFace" });
      const face = new Mesh(geometry, material); face.name = "HEAD_FACE4";
      root.getObjectByName("head").add(face);
      let seat;
      try {
        seat = prepareLocalHeroSeat(root, "brz", undefined, "head-preparation-seated");
        assert(seat);
        const owner = readDriverHeadView("head-preparation-seated"); assert(owner);
        seat.update(true); selection(owner.meshes(), [face]); assert.equal(face.visible, false);
        seat.update(true, .25); assert.equal(readDriverHeadView("head-preparation-seated"), owner);
        seat.stop(); assert.equal(readDriverHeadView("head-preparation-seated"), undefined);
        assert.equal(face.visible, true);
      } finally { seat?.stop(); geometry.dispose(); material.dispose(); }
    });
  } finally { await vite.close(); }
});
