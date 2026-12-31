import { useEffect, useState } from "react";
import { CanvasTexture, DoubleSide, Group, Mesh, MeshStandardMaterial, SkinnedMesh, SRGBColorSpace } from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { embeddedTextureImages } from "../../assets/embeddedTextureImages";
import type { V3 } from "../document/layoutDocument";
import { restTreePrimitives, treeFrame } from "../scene/geographicTreeLod";
import { releaseLocalScene } from "../scene/releaseLocalScene";
import { localArt } from "../state/localArt";
import { cityScenePool } from "./cityScenePool";
import { cityShellGeometry } from "./cityShellGeometry";
import { neighborhoodShade, type CityTreeFile } from "./cityTreeFiles";
import { readCityModel } from "./triCityArt";

type Frame = { origin: V3; rawSize: V3 };
type Primitives = ReturnType<typeof restTreePrimitives>;
type Tree = { frame: Frame; primitives: Primitives; animated?: Pick<GLTF, "scene" | "animations">; dispose(): void };
const shadeKey = "american-cities:tree-card-v1:" + neighborhoodShade.hash;

async function parseTree(blob: Blob) {
  // Parse the verified local bytes directly, even when the page disallows fetch(blob:).
  const loader = new GLTFLoader().register(embeddedTextureImages);
  const gltf = await loader.parseAsync(await blob.arrayBuffer(), "");
  try { return { gltf, frame: treeFrame(gltf.scene) }; }
  catch (error) { disposeTree(gltf.scene); throw error; }
}

function disposeTree(scene: Group) {
  scene.traverse(node => { if (node instanceof SkinnedMesh) node.skeleton.dispose(); });
  releaseLocalScene(scene);
}

// All 15 canopy and bark pieces share two materials. Preserve the actual cards and
// UVs while reducing each visible tile to one instanced draw per source material.
function batchMaterials(primitives: Primitives): Primitives {
  const groups = new Map<Mesh["material"], Primitives>();
  for (const part of primitives) {
    const group = groups.get(part.material);
    if (group) group.push(part); else groups.set(part.material, [part]);
  }
  return [...groups].flatMap(([material, group]) => {
    if (group.length === 1) return group;
    const geometry = mergeGeometries(group.map(part => part.geometry));
    if (!geometry) return group;
    group.forEach(part => part.geometry.dispose());
    geometry.computeBoundingSphere();
    return [{ geometry, material }];
  });
}

export async function prepareShadeCard(blob: Blob) {
  try {
    if (await localArt<Blob>(shadeKey)) return;
    const { gltf, frame } = await parseTree(blob);
    try {
      const { captureCityElevations } = await import("./cityShellArt");
      const [, atlas] = await captureCityElevations({ size: frame.rawSize, origin: frame.origin, source_scale: 1 }, gltf.scene);
      await localArt(shadeKey, atlas);
    } finally { disposeTree(gltf.scene); }
  } catch { /* Static source remains usable on devices without offscreen WebGL. */ }
}

async function loadCard(): Promise<Tree> {
  const atlas = await localArt<Blob>(shadeKey);
  if (!atlas) throw Error("No captured canopy");
  const image = await createImageBitmap(atlas);
  const canvas = document.createElement("canvas");
  canvas.width = image.width; canvas.height = image.height;
  try { canvas.getContext("2d")!.drawImage(image, 0, 0); } finally { image.close(); }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const material = new MeshStandardMaterial({ map, side: DoubleSide, alphaTest: .35, roughness: .95 });
  const geometry = cityShellGeometry({
    positions: Float32Array.from([-.5,0,0,.5,0,0,.5,1,0,-.5,1,0, 0,0,.5,0,0,-.5,0,1,-.5,0,1,.5]),
    indices: Uint16Array.from([0,1,2,0,2,3,4,5,6,4,6,7]),
  });
  return { frame: { origin: [0,0,0], rawSize:[1,1,1] }, primitives: [{ geometry, material }],
    dispose() { geometry.dispose(); material.dispose(); map.dispose(); } };
}

async function loadOriginal(file: CityTreeFile, signal: AbortSignal): Promise<Tree> {
  const blob = await readCityModel(file.hash);
  if (!blob) throw Error("Local tree model unavailable");
  signal.throwIfAborted();
  const { gltf, frame } = await parseTree(blob);
  try {
    signal.throwIfAborted();
    const primitives = gltf.animations.length ? [] : batchMaterials(restTreePrimitives(gltf.scene, frame));
    return { frame, animated: gltf.animations.length ? gltf : undefined, primitives,
      dispose() { primitives.forEach(p => p.geometry.dispose()); disposeTree(gltf.scene); } };
  } catch (error) { disposeTree(gltf.scene); throw error; }
}

const watchTree = cityScenePool<Tree>();
export function useCityTree(file: CityTreeFile, card: boolean) {
  const key = (card ? "card:" : "glb:") + file.hash;
  const [result, setResult] = useState<{ key: string; tree?: Tree }>();
  useEffect(() => watchTree(key, signal => card ? loadCard() : loadOriginal(file, signal),
    tree => tree.dispose(), tree => setResult({ key, tree })), [key, card, file]);
  return result?.key === key ? result : undefined;
}
