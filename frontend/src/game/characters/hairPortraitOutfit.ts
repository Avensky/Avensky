import type { Object3D } from "three";
import type { CharacterLook } from "./characterCatalog";
import { getWardrobeActorBody, getWardrobeBodyDonor, WARDROBE_BODY_DONOR_URLS } from "./wardrobeBody";
import { getWardrobeGarment } from "./wardrobeGarments";
import { applyVillagerLook, prepareVillager } from "./villagerModel";

export async function prepareHairPortrait(actor: Object3D, hair: Object3D | undefined, look: CharacterLook,
  loadScene: (url: string) => Promise<Object3D>) {
  if (!look.female) {
    const model = prepareVillager(actor, { female: false, fitted: true, hairSource: hair });
    applyVillagerLook(model, look);
    return model;
  }
  const top = getWardrobeGarment("top-05");
  const skeleton = getWardrobeActorBody(actor)?.skeleton;
  if (!top?.url || !skeleton) throw Error("Top 05 needs Vesper’s fitted body.");
  let body = getWardrobeBodyDonor(actor, skeleton);
  const scene = await loadScene(top.url);
  for (const url of WARDROBE_BODY_DONOR_URLS) {
    if (body) break;
    body = await loadScene(url).then(donor => getWardrobeBodyDonor(donor, skeleton), () => undefined);
  }
  if (!body) throw Error("The fitted body for Top 05 is unavailable.");
  const photo: CharacterLook = { ...look, garments: { top: top.id }, wardrobe: undefined, corset: undefined,
    removedClothing: ["bow", "belt"], bra: false, appearance: { ...look.appearance, color: "original",
      item_colors: { "top-05:shirt": { color: "#f1f0ed", accent: "#f1f0ed" } } } };
  const model = prepareVillager(actor, { female: true, fitted: true, hairSource: hair, garments: [{ item: top, scene }],
    garmentBody: body, removedClothing: photo.removedClothing });
  applyVillagerLook(model, photo);
  if (!model.root.getObjectByName("wardrobe-top-05")) {
    model.dispose();
    throw Error("Top 05 could not be fitted for this portrait.");
  }
  return model;
}
