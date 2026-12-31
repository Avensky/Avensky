import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { embeddedTextureImages } from "../assets/embeddedTextureImages";
import { assetUrl } from "../assets/runtimeAssets";
import manifest from "../../scripts/staging-ae86-parts.json";
import { ae86Donors } from "./ae86Installed";
import type { Ae86Parts } from "./cosmetics/ae86Parts";

type Pack = "pandem" | "mesa";
type Sources = Partial<Record<Pack, Object3D>>;
const packs = new Map<Pack, Promise<Object3D>>();

async function readPack(name: Pack) {
  const entry = manifest.find(p => p.url.endsWith("/ae86-" + name + "/model.glb"));
  if (!entry) throw Error("Missing AE86 pack metadata");
  const response = await fetch(assetUrl(entry.url));
  if (!response.ok) throw Error("AE86 parts unavailable");
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  if (bytes.byteLength !== entry.size || hash !== entry.sha256) throw Error("Invalid AE86 pack");
  const loader = new GLTFLoader().register(embeddedTextureImages);
  return (await loader.parseAsync(bytes, "")).scene;
}

function pack(name: Pack): Promise<Object3D> {
  const existing = packs.get(name);
  if (existing) return existing;
  const pending = readPack(name).catch(error => { packs.delete(name); throw error; });
  packs.set(name, pending);
  return pending;
}

// Portraits and road rigs share the two decoded sources. Each assembly
// owns its fitted meshes, and a failed source can be retried.
export async function loadAe86Parts(parts?: Ae86Parts): Promise<Sources> {
  const mask = ae86Donors(parts);
  const [pandem, mesa] = await Promise.all([
    mask & 1 ? pack("pandem") : undefined, mask & 2 ? pack("mesa") : undefined,
  ]);
  return {pandem, mesa};
}

export function heroPaint(root: Object3D) {
  const panel = root.getObjectByName("Plane012_3");
  if (panel instanceof Mesh && panel.material instanceof MeshStandardMaterial) return panel.material;
  let paint: MeshStandardMaterial | undefined;
  root.traverse(m => {
    if (!paint && m instanceof Mesh && m.material instanceof MeshStandardMaterial &&
        /^Primary(?:\.\d+)?$/.test(m.material.name)) paint = m.material;
  });
  return paint;
}
