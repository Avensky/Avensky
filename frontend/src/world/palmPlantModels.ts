import { Float32BufferAttribute, MeshStandardMaterial, SkinnedMesh, TextureLoader } from "three";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset.ts";
import { restTreePrimitives, treeFrame } from "../worldBuilder/scene/geographicTreeLod.ts";
import { leafMotion } from "../worldBuilder/scene/leafMotion.ts";
import type { GardenSpecies, PlantModel, PlantModelId } from "./palmVegetation.ts";
import { checkedBytes } from "./regionalSurface.ts";
import catalog from "../../scripts/staging-palm-gardens.json" with { type: "json" };
import meadow from "../../scripts/staging-swamp-forest.json" with { type: "json" };
import scenery from "../../scripts/staging-world-models.json" with { type: "json" };

const sycamore = scenery.find(row => row.lod===0 &&
  row.url==="/models/staging-evaluation/world/trees/sycamore/sycamore/lod0.glb");
const gardens: GardenSpecies[] = ["helios","datePalm","oleander","rose","laurel"];

export async function loadPlantModels(signal: AbortSignal, install: (id: PlantModelId, model: PlantModel) => void, meadowOnly=false) {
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

  async function loadPrivate(id: PlantModelId, entry: {url: string; sha256: string; size: number}) {
    if (!stagingAssetsEnabled || !assetAvailable(entry.url) || signal.aborted) return;
    const bytes = await checkedBytes(assetUrl(entry.url),entry.sha256,signal);
    if (bytes.byteLength!==entry.size || signal.aborted) return;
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
    if (id!=="sycamore") {
      // Each baked garden GLB uses a ground-level pivot. Centering the
      // bounds instead would put a leaning palm's roots beside its socket.
      frame.origin = [0,0,0];
      frame.rawSize[0] = frame.rawSize[2] = Math.max(frame.rawSize[0],frame.rawSize[2]);
    }
    const parts = restTreePrimitives(scene, frame);
    parts.forEach(part => own(part.geometry));
    // The approved LOD0 has textured bark and two masked canopy layers.
    // A partial texture decode can otherwise leave solid cards over the road.
    if (parts.length!==(id==="sycamore" ? 3 : 1)) return;
    let masked=0;
    for (const {geometry, material} of parts) {
      const surfaces = Array.isArray(material) ? material : [material];
      for(const m of surfaces) {
        if (!(m instanceof MeshStandardMaterial && m.map) || (id==="sycamore" && !m.normalMap)) return;
        if(m.alphaTest>0) masked++;
      }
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
    if(masked!==(id==="sycamore" ? 2 : 1)) return;
    publish(id, { parts, updateTime(seconds) { time.value=seconds; } });
  }

  // These small masked clumps share the garden instance and atlas path.
  // Stream one file at a time only after an eligible I-5 bed is resident.
  if(meadowOnly) {
    for(const id of ["GrassDetail04","GrassBigDetail01","ChamomileFlowersDetail02"] as const) {
      if(signal.aborted)return;
      const row=meadow.find(r=>r.url==="/models/nature/swamp-forest/"+id+".glb");
      if(row)await loadPrivate(id,row).catch(()=>{});
    }
    return;
  }

  // Missing or invalid private artwork cannot replace a different species.
  if (!signal.aborted) {
    // Only two small garden downloads at a time. An unavailable species must
    // not block the remaining models or the signed road sector queue.
    async function stream(first: number) {
      for (let i=first;i<gardens.length && !signal.aborted;i+=2) {
        const id = gardens[i];
        const row = catalog.find(r=>r.id===id && r.url==="/models/staging-detail/palm-gardens/"+id+".glb");
        if(row) await loadPrivate(id,row).catch(() => {});
      }
    }
    await Promise.all([sycamore && loadPrivate("sycamore",sycamore).catch(() => {}),stream(0),stream(1)]);
  }
}
