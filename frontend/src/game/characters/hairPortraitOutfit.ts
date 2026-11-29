import type { Object3D } from "three";
import type { CharacterLook } from "./characterCatalog";
import { getWardrobeActorBody, getWardrobeBodyDonor, WARDROBE_BODY_DONOR_URLS } from "./wardrobeBody";
import { getWardrobeGarment } from "./wardrobeGarments";
import { HAIR_COLOR_THEMES } from "./fittedWardrobe/hairColors";
import { DEFAULT_HAIR_GROOM } from "./fittedWardrobe/hairGroom";
import { applyVillagerLook, prepareVillager } from "./villagerModel";

function applyCatalogLook(model: ReturnType<typeof prepareVillager>, look: CharacterLook) {
  const palette = HAIR_COLOR_THEMES["Warm Chestnut"];
  const groom = { ...(look.appearance.hair_groom ?? DEFAULT_HAIR_GROOM), pieces: {} };
  const appearance = { ...look.appearance, hair_color: palette.base, hair_palette: palette, hair_groom: groom };
  applyVillagerLook(model, { ...look, hair: palette.base, appearance });
  for (const setPalette of model.hairDyes.values()) setPalette(palette, false, groom, true);
}

export async function prepareHairPortrait(actor: Object3D, hair: Object3D | undefined, look: CharacterLook,
  loadScene: (url: string) => Promise<Object3D>) {
  if (!look.female) {
    const model = prepareVillager(actor, { female: false, fitted: true, hairSource: hair });
    applyCatalogLook(model, look);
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
  applyCatalogLook(model, photo);
  if (!model.root.getObjectByName("wardrobe-top-05")) {
    model.dispose();
    throw Error("Top 05 could not be fitted for this portrait.");
  }
  return model;
}
