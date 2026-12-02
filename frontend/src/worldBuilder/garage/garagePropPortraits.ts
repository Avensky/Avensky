import type { Group } from "three";
import { assetAvailable, assetReleaseId, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { CRANE_SCALE, type GaragePropId } from "../../game/preview/garageServiceLayout";
import { objectPortrait } from "../components/prefabPortraits";

const openModels = {
  toolbox: "/open-art/garage/metal-tool-chest/metal-tool-chest.gltf",
  shelf: "/open-art/garage/metal-shelf/metal-shelf.gltf",
};
const optionalModels = {
  lockers: "/models/world/garage-evaluation/cabinet.glb",
  jack: "/models/world/garage-evaluation/car-jack.glb",
  crane: "/models/world/garage-evaluation/engine-crane.glb",
};

/** Same furniture as the room, rendered once per release into the shared
 * portrait queue. These resources are private to the thumbnail, not useGLTF's cache. */
export function garagePropPortrait(id: GaragePropId): Promise<string> {
  return objectPortrait(`garage-v1:${assetReleaseId ?? "local"}:${id}`, async () => {
    const [three, { buildFurnishings }] = await Promise.all([
      import("three"), import("../../game/preview/garageFurnishings"),
    ]);
    const furnishing = buildFurnishings(id);
    let model: Group | undefined;
    function dispose() {
      furnishing.dispose();
      // Only the private loader below owns these resources.
      const geometries = new Set<import("three").BufferGeometry>();
      const materials = new Set<import("three").Material>();
      const textures = new Set<import("three").Texture>();
      model?.traverse(child => {
        if (!(child instanceof three.Mesh)) return;
        geometries.add(child.geometry);
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
          materials.add(material);
          for (const value of Object.values(material)) if (value instanceof three.Texture) textures.add(value);
        }
      });
      geometries.forEach(value => value.dispose());
      materials.forEach(value => value.dispose());
      textures.forEach(value => value.dispose());
    }
    try {
      const required = id === "toolbox" || id === "shelf";
      const candidate = required ? openModels[id] : id !== "desk" ? optionalModels[id] : undefined;
      const url = candidate && (required || (stagingAssetsEnabled && assetAvailable(candidate))) ? candidate : undefined;
      if (url) {
        const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
          import("three/addons/loaders/GLTFLoader.js"), import("three/addons/loaders/DRACOLoader.js"),
        ]);
        const decoder = new DRACOLoader().setDecoderPath("/draco/");
        try {
          model = (await new GLTFLoader().setDRACOLoader(decoder).loadAsync(assetUrl(url))).scene;
          model.traverse(child => {
            if (!(child instanceof three.Mesh)) return;
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            for (const material of materials) if (material instanceof three.MeshStandardMaterial) {
              material.emissiveMap = material.map;
              material.emissive.setRGB(.46, .39, .31);
            }
          });
          if (id === "toolbox") { model.position.set(0, .255, -.06); model.scale.setScalar(1.12); }
          if (id === "lockers") { model.position.set(.32, 0, -.16); furnishing.showFallback("cabinet", false); }
          if (id === "crane") model.scale.setScalar(CRANE_SCALE);
          if (id === "jack" || id === "crane") {
            furnishing.group.getObjectByName(id === "jack" ? "garage-floor-jack" : "garage-engine-hoist")?.removeFromParent();
          }
          furnishing.group.add(model);
        } catch (error) {
          // The optional staging replacements use the same public fallback as
          // the live room. An unavailable chest/shelf keeps the illustrated tile.
          if (required) throw error;
        } finally { decoder.dispose(); }
      }
      return { object: furnishing.group, dispose };
    } catch (error) { dispose(); throw error; }
  }, { background: "#211c17", direction: [.95, .8, 1.5], warm: true });
}
