import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer";
import { hubAuditRigs } from "../../scripts/hub-audit-rigs.ts";
import { characterLook } from "../../src/game/characters/characterCatalog.ts";
import { applyVillagerLook, prepareVillager } from "../../src/game/characters/villagerModel.ts";
import { isCompleteRookDorian } from "../../src/game/characters/rookDorian.ts";
import { hasBindableRookOriginalOutfit } from "../../src/game/characters/rookOriginalOutfits.ts";
import { corsetModelUrls } from "../../src/game/characters/wardrobe.ts";
import { hasBindableStandaloneCorset } from "../../src/game/characters/standaloneCorset.ts";
import { getWardrobeActorBody, getWardrobeBodyDonor, WARDROBE_BODY_DONOR_URLS } from "../../src/game/characters/wardrobeBody.ts";
import { hasBindableWardrobeGarment } from "../../src/game/characters/wardrobeGarmentFit.ts";
import { getWardrobeGarment, wardrobeGarmentModelUrl } from "../../src/game/characters/wardrobeGarments.ts";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const sources = new Map();
const sofa = {
  url: "/models/interiors/loft13/loft13-sofa.glb", size: 1623340,
  sha256: "9fe844236a89f4ec89417e598ae6284f3d0a48a18c28b32a22e58d5cbfef1192",
};

async function read(url, expected) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Missing " + url);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength < 12 || new DataView(bytes).getUint32(0, true) !== 0x46546c67)
    throw new Error("Expected a GLB at " + url + ". Check the installed private assets and Git LFS.");
  if (expected) {
    if (bytes.byteLength !== expected.size) throw new Error("Unexpected byte count at " + url);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const digest = Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
    if (digest !== expected.sha256) throw new Error("Asset revision mismatch at " + url);
  }
  return (await loader.parseAsync(bytes, url.slice(0, url.lastIndexOf("/") + 1))).scene;
}

function source(url, expected) {
  if (!sources.has(url)) sources.set(url, read(url, expected).catch(error => {
    sources.delete(url);
    throw error;
  }));
  return sources.get(url);
}

export async function loadBed() {
  const url = "/models/interiors/gray-house/Bed-LOD1.glb";
  return source(url, { size:3906052, sha256:"44f13e84ac6d3c9235ffa97fdb688af7bc65815be447cb7a4cce6b185c8bb311" });
}

export async function loadSofa() {
  const couch = await source(sofa.url, sofa);
  const bounds = new Box3().setFromObject(couch, true);
  const middle = bounds.getCenter(new Vector3());
  // The closest point of the owned sofa stays behind both open hands.
  couch.position.add(new Vector3(-middle.x, -bounds.min.y, -.84 - bounds.max.z));
  return couch;
}

async function vesperOutfit(base) {
  const skeleton = getWardrobeActorBody(base)?.skeleton;
  if (!skeleton) throw new Error("Vesper is missing her wardrobe rig.");
  const item = getWardrobeGarment("pants-04");
  const url = item && wardrobeGarmentModelUrl(item, "garage");
  if (!url) throw new Error("Install Vesper's pants-04 and restart Vite.");
  const pants = { item, scene: await source(url) };
  if (!hasBindableWardrobeGarment(pants, skeleton)) throw new Error("Pants do not bind to the installed Vesper.");
  let garmentBody = getWardrobeBodyDonor(base, skeleton);
  for (const path of WARDROBE_BODY_DONOR_URLS) {
    if (garmentBody) break;
    garmentBody = await source(path).then(scene => getWardrobeBodyDonor(scene, skeleton), () => undefined);
  }
  if (!garmentBody) throw new Error("Install vesper-body.glb or gothic-02.mobile.glb.");
  const trial = { set: "gothic-05", waist: "tucked", shirt: "none" };
  const look = characterLook({ id: "mara-vega", outfit: "shop-crew", wardrobeTrial: trial,
    garments: { pants: item.id } });
  for (const path of corsetModelUrls(trial, "garage")) {
    const scene = await source(path).catch(() => null);
    const corsetSource = { set: trial.set, scene };
    if (scene && hasBindableStandaloneCorset(corsetSource, skeleton)) {
      return { look, garments: [pants], garmentBody, corsetSource };
    }
  }
  throw new Error("Install a matching Gothic 05 high-collar corset and restart Vite.");
}

async function dorianOutfit(base) {
  // Use the full cut body and its matching outfit. Never tint the fallback shirt.
  const item = getWardrobeGarment("dorian-original-06");
  if (!item) throw new Error("Missing Dorian original 06 in the wardrobe catalog.");
  const outfit = { item, scene: await source(item.url, item) };
  if (!hasBindableRookOriginalOutfit(base, outfit)) throw new Error("Dorian outfit 06 has an incompatible skeleton.");
  const look = characterLook({ id: "jules-okafor", outfit: item.id });
  return { look, garments: [outfit] };
}

export async function loadHero(name) {
  const rig = hubAuditRigs.find(entry => entry.name === name);
  const base = await source(rig.url);
  if ((name === "Dorian") !== isCompleteRookDorian(base)) throw new Error("Check the installed " + name + " GLB.");
  const { look, ...options } = name === "Vesper" ? await vesperOutfit(base)
    : name === "Dorian" ? await dorianOutfit(base)
    : { look: characterLook({ id: "jules-okafor", outfit: "night-run" }) };
  if (!look) throw new Error("Cannot resolve " + name + "'s look.");
  const model = prepareVillager(base, { ...options, female: name === "Vesper", fitted: true,
    removedClothing: look.removedClothing, animateFace: true });
  try {
    applyVillagerLook(model, look);
    if (model.root.userData.animationRigName !== name) throw new Error("Unexpected rig for " + name);
    if (name === "Dorian" && model.root.userData.rookOriginalOutfit !== "dorian-original-06")
      throw new Error("Dorian's original assembly was not attached.");
    if (name === "Vesper" && (!model.detachedCorset ||
        !model.root.getObjectByName("wardrobe-pants-04")?.getObjectByProperty("type", "SkinnedMesh")))
      throw new Error("Vesper's two garments were not both fitted.");
    return model;
  } catch (error) {
    model.dispose();
    throw error;
  }
}
