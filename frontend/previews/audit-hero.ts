import type { Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer";
import { applyVillagerLook, prepareVillager } from "../src/game/characters/villagerModel";
import { isCompleteRookDorian } from "../src/game/characters/rookDorian";
import { characterLook } from "../src/game/characters/characterCatalog";
import { usesFittedAnimation } from "../src/game/characters/animationFit";
import { getWardrobeActorBody, getWardrobeBodyDonor, WARDROBE_BODY_DONOR_URLS } from "../src/game/characters/wardrobeBody";
import { hasBindableWardrobeGarment } from "../src/game/characters/wardrobeGarmentFit";
import { importedWardrobeItems, wardrobeGarmentModelUrl, type WardrobeGarment } from "../src/game/characters/wardrobeGarments";
import type { hubAuditRigs } from "../scripts/hub-audit-rigs";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

// Retain immutable sources for this preview page. Each outfit still owns
// its prepared skeleton, pose bindings and garment materials.
const scenes = new Map<string, Object3D>();
async function sourceScene(url: string) {
  const cached = scenes.get(url);
  if (cached) return cached;
  const { scene } = await loader.loadAsync(url);
  scenes.set(url, scene);
  return scene;
}

export function installedVesperPants() {
  return importedWardrobeItems.filter(item => item.slot === "pants" && !item.retired
    && (!item.characterId || item.characterId === "mara-vega") && wardrobeGarmentModelUrl(item, "garage"));
}

async function loadTrousers(actor: Object3D, item: WardrobeGarment) {
  const skeleton = getWardrobeActorBody(actor)?.skeleton;
  const url = wardrobeGarmentModelUrl(item, "garage");
  if (!skeleton || !url) throw new Error("Install Vesper and the selected trousers first.");
  const garment = { item, scene: await sourceScene(url) };
  if (!hasBindableWardrobeGarment(garment, skeleton)) throw new Error("Trousers do not match Vesper's skeleton.");
  let garmentBody = getWardrobeBodyDonor(actor, skeleton);
  for (const path of WARDROBE_BODY_DONOR_URLS) {
    if (garmentBody) break;
    garmentBody = await sourceScene(path).then(scene => getWardrobeBodyDonor(scene, skeleton), () => undefined);
  }
  if (!garmentBody) throw new Error("Install Vesper's wardrobe body or gothic-02.mobile.glb to preview trousers.");
  return { garments: [garment], garmentBody };
}

export async function loadAuditHero({ name, url }: typeof hubAuditRigs[number], pants?: WardrobeGarment) {
  const female = name === "Vesper";
  if (pants && (!female || pants.slot !== "pants")) throw new Error("Select Vesper to preview her trousers.");
  const source = await sourceScene(url);
  if ((name === "Dorian") !== isCompleteRookDorian(source))
    throw new Error(`Expected ${name} at ${url}. Check the installed rig before recording.`);
  const look = characterLook({ id: female ? "mara-vega" : "jules-okafor", outfit: female ? "shop-crew" : "race-crew",
    garments: pants ? { pants: pants.id } : undefined })!;
  const outfit = pants && await loadTrousers(source, pants);
  const model = prepareVillager(source, { female, fitted: usesFittedAnimation(look), ...outfit });
  if (model.root.userData.animationRigName !== name) throw new Error(`Unexpected rig for ${name}`);
  applyVillagerLook(model, look);
  if (pants && !model.root.getObjectByName("wardrobe-" + pants.id)?.getObjectByProperty("type", "SkinnedMesh")) {
    model.dispose();
    throw new Error("Could not fit " + pants.label + " to Vesper.");
  }
  return model;
}
