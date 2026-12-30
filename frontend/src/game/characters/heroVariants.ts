import { characterLook, installedHairStyles, type CharacterLook } from "./characterCatalog";
import { creatorChoice } from "./characterStyles";
import { getWardrobeGarment, wardrobeGarmentModelUrl } from "./wardrobeGarments";

// Pick from the real creator and wardrobe catalog. The index is a fixed role
// or place, so boarding another passenger never changes an existing outfit.
const cast = [
  ["service-bay", "male", "warm", "espresso", "natural", "rook-defined-contour"],
  ["boardwalk", "female", "golden", "espresso", "Mia_01", "vesper-soft-contour"],
  ["street", "male", "deep", "original", "RCut_03", "rook-soft-contour"],
  ["evening", "female", "pearl", "copper", "Pixie_01", "vesper-defined-contour"],
  ["fieldwork", "male", "olive", "dirty-blonde", "natural", "original"],
  ["spotlight", "female", "umber", "original", "Isabelle_01", "original"],
  ["workshop", "male", "ivory", "ash", "RCut_01", "rook-defined-contour"],
  ["trailhead", "female", "sand", "dirty-blonde", "Mia_01", "vesper-defined-contour"],
  ["backstreet", "male", "mahogany", "espresso", "natural", "rook-soft-contour"],
  ["night-shift", "female", "warm", "espresso", "Pixie_01", "vesper-soft-contour"],
] as const;
const looks = new Map<number, CharacterLook>();

export function heroVariant(index: number): CharacterLook {
  const key = Math.abs(Math.trunc(index)) % cast.length;
  const cached = looks.get(key);
  if (cached) return cached;
  const [style, body, skin, hair_color, preferred, face_shape] = cast[key];
  const choice = creatorChoice(style, body);
  const cuts = installedHairStyles(choice.id).filter(cut => cut.id !== "Village_Braid_01");
  const hair = cuts.find(cut => cut.id === preferred)?.id ??
    (body === "female" ? cuts[0]?.id ?? "Village_Braid_01" : "natural");
  const pants = body === "female" && getWardrobeGarment("pants-01");
  const look = characterLook({
    ...choice,
    appearance: { ...choice.appearance!, hair, hair_color, skin, face_shape },
    ...(pants && wardrobeGarmentModelUrl(pants, "portrait") ? { garments: { pants: pants.id } } : {}),
  })!;
  looks.set(key, look);
  return look;
}
