import { Color, DoubleSide, Float32BufferAttribute, MeshStandardMaterial, SkinnedMesh, SRGBColorSpace, TextureLoader } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset.ts";
import { coastalPalm } from "../worldBuilder/scene/coastalPalm.ts";
import { geographicTreeCanopy } from "../worldBuilder/scene/geographicTreeCanopy.ts";
import { restTreePrimitives, treeFrame } from "../worldBuilder/scene/geographicTreeLod.ts";
import { leafMotion } from "../worldBuilder/scene/leafMotion.ts";
import { coastalPlantGeometry } from "./coastalPlantGeometry.ts";
import type { GardenSpecies, PlantModel, PlantModelId } from "./palmVegetation.ts";
import { createSouthBayUnderstorey } from "./southBayUnderstorey.ts";
import { checkedBytes } from "./regionalSurface.ts";
import catalog from "../../scripts/staging-palm-gardens.json" with { type: "json" };

const atlas = new URL("../assets/terrain/city-foliage.webp", import.meta.url).href;
const sycamore = "/models/staging-evaluation/world/trees/sycamore/sycamore/lod2.glb";

// One spread of flowering stems above the normalized chamise crown, with
// the golden centers and leaves retained from the coastal poppy geometry.
function flowers() {
  const center = new Color("#eaa021");
  const clumps = Array.from({ length: 5 }, (_, i) => {
    const g = coastalPlantGeometry("poppy");
    const tint = new Color(["#cf2843", "#f15678", "#b51c38", "#eb385d"][i%4]);
    const colors = g.getAttribute("color");
    for (let j=0; j<colors.count; ++j) {
      const r = colors.getX(j), green = colors.getY(j);
      if (r > 1.6*green && Math.abs(r*center.g-green*center.r) > .001) {
        colors.setXYZ(j, r*tint.r, r*tint.g, r*tint.b);
      }
    }
    const angle = i*2.399963, radius = .29*Math.sqrt(i/4), size = .8-.17*(i%3)/2;
    return g.scale(size,size,size).rotateY(angle)
      .translate(radius*Math.cos(angle), .63-.61*radius, radius*Math.sin(angle));
  });
  const geometry = mergeGeometries(clumps);
  clumps.forEach(g => g.dispose());
  return geometry;
}

export function loadPlantModels(signal: AbortSignal, install: (id: PlantModelId, model: PlantModel) => void) {
  if (signal.aborted) return;
  const resources: {dispose(): void}[] = [];
  signal.addEventListener("abort", () => resources.splice(0).forEach(r => r.dispose()), { once: true });
  function own<T extends {dispose(): void}>(resource: T) {
    if (signal.aborted) resource.dispose();
    else resources.push(resource);
    return resource;
  }
  function publish(id: PlantModelId, model: PlantModel) {
    if (!signal.aborted) install(id, model);
  }
  const time = { value: 0 };
  const solid = () => own(new MeshStandardMaterial({ side: DoubleSide, vertexColors: true, roughness: .92 }));
  const palm = solid(), garden = solid();
  palm.onBeforeCompile = leafMotion(time);
  publish("palm", { parts: [{ geometry: own(coastalPalm(false)), material: palm }],
    updateTime(seconds) { time.value = seconds; } });
  publish("palmFar", { parts: [{ geometry: own(coastalPalm(true)), material: palm }],
    updateTime(seconds) { time.value = seconds; } });
  publish("agave", { parts: [{ geometry: own(coastalPlantGeometry("agave")), material: garden }] });

  async function loadAtlas() {
    const texture = own(await new TextureLoader().loadAsync(atlas));
    if (signal.aborted) return;
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    const { geometries, material, updateTime } = own(createSouthBayUnderstorey(texture));
    const shrub = { geometry: geometries.chamise, material };
    publish("bush", { parts: [shrub], updateTime });
    publish("sumac", { parts: [{ geometry: geometries["laurel-sumac"], material }], updateTime });
    publish("flower", { parts: [shrub, { geometry: own(flowers()), material: garden }], updateTime });
    const acacia = own(geographicTreeCanopy("stage-tree-acacia-2", "middle"));
    publish("tree", { parts: [{ geometry: acacia, material }], updateTime });
  }

  async function loadPrivate(id: GardenSpecies | "sycamore", path: string,
    entry?: {sha256: string; size: number}) {
    if (!stagingAssetsEnabled || !assetAvailable(path) || signal.aborted) return;
    const url = assetUrl(path);
    const bytes = entry ? await checkedBytes(url,entry.sha256,signal)
      : await fetch(url,{signal}).then(response => response.ok ? response.arrayBuffer() : null);
    if (!bytes || (entry && bytes.byteLength!==entry.size) || signal.aborted) return;
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    if (signal.aborted) return;
    // Embedded images must follow the signed-in document's img-src policy.
    const loader = new GLTFLoader().register(parser => {
      parser.textureLoader = new TextureLoader(parser.options.manager);
      return { name: "PalmEmbeddedImages" };
    });
    const { scene } = await loader.parseAsync(bytes, "");
    // Rest-pose geometry is cloned; source materials and textures are shared.
    own({ dispose() {
      scene.traverse(node => { if (node instanceof SkinnedMesh) node.skeleton.dispose(); });
      disposeVehicleAsset(scene);
    } });
    if (signal.aborted) return;
    const frame = treeFrame(scene);
    if (entry) {
      // Each baked garden GLB uses a ground-level pivot. Centering the
      // bounds instead would put a leaning palm's roots beside its socket.
      frame.origin = [0,0,0];
      frame.rawSize[0] = frame.rawSize[2] = Math.max(frame.rawSize[0],frame.rawSize[2]);
    }
    const parts = restTreePrimitives(scene, frame);
    parts.forEach(part => own(part.geometry));
    for (const {geometry, material} of parts) {
      if (!entry) continue;
      // A missing alpha texture must never leave a solid rectangle in traffic.
      const surfaces = Array.isArray(material) ? material : [material];
      if (!surfaces.every(m => m instanceof MeshStandardMaterial && m.map && m.alphaTest>0)) return;
      if (id==="helios" || id==="datePalm") {
        const position = geometry.getAttribute("position");
        const flex = new Float32Array(position.count);
        for (let i=0;i<flex.length;i++) {
          if (position.getY(i)>.54)
            flex[i]=Math.min(1,Math.hypot(position.getX(i),position.getZ(i))*2.2);
        }
        geometry.setAttribute("leafFlex",new Float32BufferAttribute(flex,1));
        for (const m of surfaces) m.onBeforeCompile=leafMotion(time);
      }
    }
    publish(id, { parts, updateTime(seconds) { time.value=seconds; } });
  }

  // Independent upgrades: a missing model or image leaves the proxies visible.
  if (!signal.aborted) {
    void loadAtlas().catch(() => {});
    void loadPrivate("sycamore",sycamore).catch(() => {});
    // Only two small garden downloads at a time. An unavailable species must
    // not block the remaining models or the signed road sector queue.
    async function stream(first: number) {
      for (let i=first;i<catalog.length && !signal.aborted;i+=2) {
        const row = catalog[i];
        await loadPrivate(row.id as GardenSpecies,row.url,row).catch(() => {});
      }
    }
    void stream(0);
    void stream(1);
  }
}
