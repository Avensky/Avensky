import { Color, DirectionalLight, HemisphereLight, Mesh, PerspectiveCamera, Scene, Skeleton, SkinnedMesh, WebGLRenderer, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer";
import { applyVillagerLook, prepareVillager } from "../src/game/characters/villagerModel";
import { characterLook } from "../src/game/characters/characterCatalog";
import { createHubCharacterMotion } from "../src/game/hub/hubCharacterMotion";

// Real cached GLBs, independent actors, and actual renderer work. This fixture
// intentionally does not load a world or pretend to benchmark a physical phone.
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(960, 600); renderer.setPixelRatio(1); document.body.append(renderer.domElement);
const scene = new Scene(); scene.background = new Color("#8da4ac");
scene.add(new HemisphereLight("#e6f0ff", "#596e62", 3));
const sun = new DirectionalLight("#fff2de", 4); sun.position.set(3, 7, 5); scene.add(sun);
const camera = new PerspectiveCamera(38, 960 / 600, .03, 100);
camera.position.set(0, 3.2, 11); camera.lookAt(0, 1, -.7); camera.updateMatrixWorld();
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
type Hero = "Vesper" | "Rook";
type Model = ReturnType<typeof prepareVillager>;
type Attribute = BufferAttribute | InterleavedBufferAttribute;
const array = (attribute: Attribute) => "isInterleavedBufferAttribute" in attribute ? attribute.data.array : attribute.array;
const attributes = (geometry: BufferGeometry) => [geometry.index, ...Object.values(geometry.attributes), ...Object.values(geometry.morphAttributes).flat()].filter((a): a is Attribute => Boolean(a));
const hash = async (data: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(data))), byte => byte.toString(16).padStart(2, "0")).join("");
const textHash = (value: unknown) => hash(new TextEncoder().encode(JSON.stringify(value)));

async function geometryDigest(model: Model) {
  const meshes: Mesh[] = []; model.root.traverse(object => { if (object instanceof Mesh) meshes.push(object); });
  return textHash(await Promise.all(meshes.map(async mesh => {
    const geometry = mesh.geometry;
    return [mesh.name, geometry.groups, geometry.drawRange, geometry.morphTargetsRelative,
      await Promise.all(attributes(geometry).map(async attribute => {
        const values = array(attribute);
        return [attribute.itemSize, attribute.normalized, values.constructor.name,
          "isInterleavedBufferAttribute" in attribute ? [attribute.data.stride, attribute.offset] : null,
          await hash(new Uint8Array(values.buffer, values.byteOffset, values.byteLength))];
      }))];
  })));
}

function resources(models: Model[]) {
  const geometries = new Set<BufferGeometry>(), buffers = new Set<ArrayLike<number> & { byteLength: number }>();
  const skeletons = new Set<Skeleton>(), materials = new Set(), textures = new Set(), bones = new Set();
  let meshCount = 0, skinnedMeshes = 0;
  for (const model of models) model.root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    meshCount++; geometries.add(object.geometry);
    for (const attribute of attributes(object.geometry)) buffers.add(array(attribute));
    if (object instanceof SkinnedMesh) { skinnedMeshes++; skeletons.add(object.skeleton); for (const bone of object.skeleton.bones) bones.add(bone); }
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value && typeof value === "object" && "isTexture" in value) textures.add(value);
    }
  });
  return { meshCount, skinnedMeshes, geometries: geometries.size, geometryBufferBytes: [...buffers].reduce((sum, buffer) => sum + buffer.byteLength, 0),
    skeletons: skeletons.size, bones: bones.size, materials: materials.size, textures: textures.size,
    boneMatrixBytes: [...skeletons].reduce((sum, skeleton) => sum + skeleton.boneMatrices.byteLength, 0),
    boneTextureBytes: [...skeletons].reduce((sum, skeleton) => sum + (skeleton.boneTexture?.image.data.byteLength ?? 0), 0) };
}

let skeletonUpdates = 0;
const originalUpdate = Skeleton.prototype.update;
Skeleton.prototype.update = function () { skeletonUpdates++; return originalUpdate.call(this); };
let displayed: { models: Model[]; motions: ReturnType<typeof createHubCharacterMotion>[] } | undefined;
const clear = () => {
  if (!displayed) return;
  for (const motion of displayed.motions) motion.dispose();
  for (const model of displayed.models) { scene.remove(model.root); model.dispose(); }
  displayed = undefined;
};

try {
  const sources = {
    Vesper: (await loader.loadAsync("/models/characters/villagers/villager-female/villager-female.portrait.glb")).scene,
    Rook: (await loader.loadAsync("/models/characters/villagers/villager-male/villager-male.glb")).scene,
  };
  const looks = (hero: Hero, index: number) => {
    const base = characterLook({ id: hero === "Vesper" ? "mara-vega" : "jules-okafor", outfit: hero === "Vesper" ? "shop-crew" : "race-crew" })!;
    return { ...base, fabric: index % 2 ? "#315ba1" : "#864459", appearance: { ...base.appearance,
      color: index % 2 ? "#315ba1" : "#864459", hair: index % 4 === 1 ? "cropped" : base.appearance.hair,
      face_shape: index % 2 ? "vesper-soft-contour" : undefined } };
  };
  const prepare = (hero: Hero, index: number) => {
    const model = prepareVillager(sources[hero], { female: hero === "Vesper", animateFace: true });
    applyVillagerLook(model, looks(hero, index)); return model;
  };
  const sample = async (hero: Hero, count = 8) => {
    clear();
    camera.position.set(0, count > 2 ? 3.2 : 2, count > 2 ? 11 : 5);
    camera.lookAt(0, 1, -.7); camera.updateMatrixWorld();
    const models: Model[] = [], preparationMs: number[] = [], motionPreparationMs: number[] = [];
    const motions: ReturnType<typeof createHubCharacterMotion>[] = [];
    for (let index = 0; index < count; index++) {
      const start = performance.now(), model = prepare(hero, index); preparationMs.push(performance.now() - start);
      models.push(model);
      const startMotion = performance.now(); motions.push(createHubCharacterMotion(model.root)); motionPreparationMs.push(performance.now() - startMotion);
      scene.add(model.root);
    }
    displayed = { models, motions };
    for (let frame = 0; frame < 120; frame++) for (let index = 0; index < count; index++) {
      motions[index].update(1 / 60, { speed: index % 3 === 0 ? 0 : index % 3 === 1 ? 2.45 : 5.15, grounded: true }, undefined, frame * 1000 / 60);
    }
    models.forEach((model, index) => { model.root.position.x = ((index % 4) - (Math.min(4, count) - 1) / 2) * 1.35; model.root.position.z = -Math.floor(index / 4) * 1.65; });
    renderer.render(scene, camera); skeletonUpdates = 0; renderer.render(scene, camera);
    const visible = { draws: renderer.info.render.calls, triangles: renderer.info.render.triangles, skeletonUpdates, ...resources(models) };
    // Measure the existing offscreen behavior honestly, without changing mesh
    // bounds or hiding potential shadow casters as part of this refactor.
    camera.lookAt(0, 3.2, 30); camera.updateMatrixWorld(); skeletonUpdates = 0; renderer.render(scene, camera);
    const offscreen = { draws: renderer.info.render.calls, triangles: renderer.info.render.triangles, skeletonUpdates };
    camera.lookAt(0, 1, -.7); camera.updateMatrixWorld(); renderer.render(scene, camera);
    const independent = models.length < 2 || models[0].root.getObjectByName("head") !== models[1].root.getObjectByName("head");
    const peer = models[1], peerBefore = peer ? await geometryDigest(peer) : undefined;
    const appearanceBefore = peer ? peer.materials.values().next().value?.color.toArray() : undefined;
    applyVillagerLook(models[0], looks(hero, 3));
    const appearanceIsolated = !peer || JSON.stringify(appearanceBefore) === JSON.stringify(peer.materials.values().next().value?.color.toArray()) && peerBefore === await geometryDigest(peer);
    applyVillagerLook(models[0], looks(hero, 0));
    const geometrySha256 = await geometryDigest(models[0]);
    // Timings are warm preparations while a compatible actor remains alive.
    // They exclude network/image decode, clip compilation and renderer setup.
    const warmPreparationMs: number[] = [];
    for (let index = 0; index < 8; index++) {
      const start = performance.now(), model = prepare(hero, index); warmPreparationMs.push(performance.now() - start); model.dispose();
    }
    renderer.render(scene, camera);
    document.getElementById("label")!.textContent = `${hero}: ${count} independently posed actors, varied dyes and stock hair choices`;
    return { hero, count, preparationMs, warmPreparationMs, motionPreparationMs, visible, offscreen, independentSkeletonBones: independent,
      appearanceIsolated, geometrySha256, geometryAfterPeerDisposalSha256: undefined as string | undefined };
  };
  const measure = async () => {
    const rows = [];
    for (const hero of ["Vesper", "Rook"] as const) {
      const row = await sample(hero);
      const active = displayed!;
      // Releasing one actor must not dispose live peers' shared geometry or
      // skeleton resources. Renderer output for the survivor remains usable.
      const first = active.models.shift()!, motion = active.motions.shift()!;
      motion.dispose(); scene.remove(first.root); first.dispose(); renderer.render(scene, camera);
      row.geometryAfterPeerDisposalSha256 = await geometryDigest(active.models[0]); rows.push(row);
    }
    return rows;
  };
  Object.assign(window, { sharedCharacterAudit: { sample, measure, renderer: renderer.getContext().getParameter(renderer.getContext().RENDERER) } });
} catch (error) { Object.assign(window, { sharedCharacterAuditError: String(error) }); }
