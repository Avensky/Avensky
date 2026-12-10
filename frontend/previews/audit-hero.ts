import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer";
import { applyVillagerLook, prepareVillager } from "../src/game/characters/villagerModel";
import { isCompleteRookDorian } from "../src/game/characters/rookDorian";
import { characterLook } from "../src/game/characters/characterCatalog";
import type { hubAuditRigs } from "../scripts/hub-audit-rigs";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export async function loadAuditHero({ name, url }: typeof hubAuditRigs[number]) {
  const female = name === "Vesper";
  const source = await loader.loadAsync(url);
  if ((name === "Dorian") !== isCompleteRookDorian(source.scene))
    throw new Error(`Expected ${name} at ${url}. Check the installed rig before recording.`);
  const model = prepareVillager(source.scene, { female, fitted: !female });
  if (model.root.userData.animationRigName !== name) throw new Error(`Unexpected rig for ${name}`);
  applyVillagerLook(model, characterLook({ id: female ? "mara-vega" : "jules-okafor", outfit: female ? "shop-crew" : "race-crew" })!);
  return model;
}
