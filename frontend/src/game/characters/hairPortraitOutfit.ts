import { LatheGeometry, Mesh, MeshStandardMaterial, Vector2, type Object3D } from "three";
import type { CharacterLook } from "./characterCatalog";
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

/** Work on the portrait clone only. Preserve the fitted scalp and bonnet,
 * replacing all visible facial surfaces and the shoulders with one glaze. */
export function prepareHairPortrait(actor: Object3D, hair: Object3D | undefined, look: CharacterLook) {
  const model = prepareVillager(actor, { female: look.female, fitted: true, hairSource: hair });
  applyCatalogLook(model, look);
  const glaze = new MeshStandardMaterial({ color: 0xeee9de, roughness: .32 });
  model.root.traverseVisible(part => {
    if (!(part instanceof Mesh)) return;
    if (part.parent === model.fittedHair || /hair|bonnet|hat/i.test(part.name + " " + part.parent?.name)) return;
    if (/^HEAD_FACE4_GEO(_[134])?$|^Rook_(Head|Eyes|Cornea|Caruncle|Teeth)$/.test(part.name)) part.material = glaze;
    else part.visible = false;
  });
  const profile = [[0, 0], [.092, 0], [.095, .006], [.095, .012], [.09, .016], [.105, .022],
    [.112, .03], [.105, .036], [.067, .049], [.052, .058], [.046, .068], [.044, .115], [0, .115]];
  const geometry = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 64);
  const bust = new Mesh(geometry, glaze);
  bust.name = "Porcelain bust";
  bust.scale.set(look.female ? 1 : 1.1, 1, look.female ? .94 : 1.15);
  bust.position.set(0, look.female ? 1.383 : 1.501, look.female ? 0 : .025);
  model.root.add(bust);
  const dispose = model.dispose;
  model.dispose = () => { geometry.dispose(); glaze.dispose(); dispose(); };
  return model;
}
