import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial } from "three";
import { createServer } from "vite";

test("opaque fleet windows receive owned transparent materials without changing paint, lamps or cached art", async () => {
  const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
  const geometry = new BoxGeometry(), source = new Group();
  // BRZ and AE86 medium exports have an opaque, alpha=1 `glass` material.
  const glass = new MeshStandardMaterial({ color: 0xffffff, metalness: .22, roughness: .22, vertexColors: true });
  glass.name = "glass";
  const paint = new MeshStandardMaterial({ color: 0xd8b034 }); paint.name = "paint";
  const trim = new MeshStandardMaterial({ color: 0x272727 }); trim.name = "trim";
  const pane = new Mesh(geometry, glass), body = new Mesh(geometry, paint), molding = new Mesh(geometry, trim);
  pane.name = "glass"; body.name = "paint"; molding.name = "trim";
  source.add(pane, body, molding);
  let first, second;
  try {
    const { prepareGarageFleetVehicle } = await vite.ssrLoadModule("/src/game/preview/prepareGarageFleetVehicle.ts");
    first = prepareGarageFleetVehicle(source); second = prepareGarageFleetVehicle(source);
    const window = first.root.getObjectByName("glass"), windowMaterial = window.material;
    const bodyMaterial = first.root.getObjectByName("paint").material;
    assert.notEqual(windowMaterial, glass);
    assert.notEqual(windowMaterial, second.root.getObjectByName("glass").material);
    assert.equal(window.geometry, geometry, "window tint correction cannot copy or edit the shared vertex buffers");
    assert.equal(windowMaterial.transparent, true);
    assert.equal(windowMaterial.depthWrite, false);
    assert.equal(windowMaterial.side, DoubleSide, "glass remains visible from the driver's seat");
    assert.equal(windowMaterial.forceSinglePass, true, "a pane must not accumulate opacity in two transparent passes");
    assert.equal(windowMaterial.alphaTest, 0);
    assert.equal(windowMaterial.opacity, glass.opacity, "authored lamp alpha in the same fleet glass draw remains available");
    assert.equal(windowMaterial.color.getHex(), glass.color.getHex(), "authored red and clear lamp vertex colors retain their material tint");
    assert.notEqual(windowMaterial.customProgramCacheKey(), bodyMaterial.customProgramCacheKey());
    assert.equal(bodyMaterial.transparent, false);
    assert.equal(first.root.getObjectByName("trim").material.transparent, false);
    first.paint({ body: "#e40822", finish: "matte", metallic: .2, seats: "factory", skin: "factory" });
    assert.equal(bodyMaterial.color.getHexString(), "e40822");
    assert.equal(windowMaterial.color.getHex(), glass.color.getHex());
    assert.equal(windowMaterial.roughness, glass.roughness);
    assert.equal(glass.transparent, false); assert.equal(glass.depthWrite, true);
    assert.equal(paint.color.getHex(), 0xd8b034);
    let sourceDisposed = 0, ownedDisposed = 0;
    geometry.addEventListener("dispose", () => sourceDisposed++);
    glass.addEventListener("dispose", () => sourceDisposed++);
    windowMaterial.addEventListener("dispose", () => ownedDisposed++);
    first.dispose(); first = null;
    assert.equal(ownedDisposed, 1); assert.equal(sourceDisposed, 0);
  } finally {
    first?.dispose(); second?.dispose(); geometry.dispose(); glass.dispose(); paint.dispose(); trim.dispose(); await vite.close();
  }
});

test("unnamed seed materials shared by a window and body are cloned separately by role", async () => {
  const vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
  const geometry = new BoxGeometry(), material = new MeshStandardMaterial(), source = new Group();
  for (const name of ["paint", "glass"]) { const mesh = new Mesh(geometry, material); mesh.name = name; source.add(mesh); }
  let prepared;
  try {
    const { prepareGarageFleetVehicle } = await vite.ssrLoadModule("/src/game/preview/prepareGarageFleetVehicle.ts");
    prepared = prepareGarageFleetVehicle(source);
    const body = prepared.root.getObjectByName("paint").material, pane = prepared.root.getObjectByName("glass").material;
    assert.notEqual(body, pane);
    assert.equal(body.transparent, false); assert.equal(pane.transparent, true);
    prepared.paint({ body: "#369ace", finish: "gloss", metallic: .42, seats: "factory", skin: "factory" });
    assert.equal(body.color.getHexString(), "369ace"); assert.equal(pane.color.getHexString(), "ffffff");
    assert.equal(material.transparent, false); assert.equal(material.color.getHexString(), "ffffff");
  } finally { prepared?.dispose(); geometry.dispose(); material.dispose(); await vite.close(); }
});
