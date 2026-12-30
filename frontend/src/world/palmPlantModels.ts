import { DoubleSide, Float32BufferAttribute, MeshStandardMaterial, SkinnedMesh, TextureLoader } from "three";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset.ts";
import { restTreePrimitives, treeFrame } from "../worldBuilder/scene/geographicTreeLod.ts";
import { leafMotion } from "../worldBuilder/scene/leafMotion.ts";
import { coastalPlantGeometry } from "./coastalPlantGeometry.ts";
import type { GardenSpecies, PlantModel, PlantModelId } from "./palmVegetation.ts";
import { checkedBytes } from "./regionalSurface.ts";
import catalog from "../../scripts/staging-palm-gardens.json" with { type: "json" };

const sycamore = "/models/staging-evaluation/world/trees/sycamore/sycamore/lod2.glb";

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
  const garden = own(new MeshStandardMaterial({ side: DoubleSide, vertexColors:true, roughness:.92 }));
  publish("agave", { parts: [{ geometry: own(coastalPlantGeometry("agave")), material: garden }] });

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

  // Missing or invalid private artwork cannot replace a different species.
  if (!signal.aborted) {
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
