import type { HeroAppearance } from "./heroLoadouts";

// sRGB swatches. Keep the saved appearance in ordinary editable colors.
export const coastFinishes = [
  { name: "Modern", body: "#618195", rim: "#798189" },
  { name: "Classic", body: "#d36550", rim: "#c5c8ce" },
  { name: "Vintage", body: "#81ad90", rim: "#cbba9e" },
] as const;

type Pair = typeof coastFinishes[number];

export function matchesCoastFinish(look: HeroAppearance, pair: Pair) {
  const { wheels } = look;
  return look.body.toLowerCase() === pair.body && (wheels
    ? wheels.front.face.toLowerCase() === pair.rim && wheels.rear.face.toLowerCase() === pair.rim
    : look.rimColor?.toLowerCase() === pair.rim);
}

export function coastFinishPatch(applied: HeroAppearance, pair: Pair): Partial<HeroAppearance> {
  // Like a custom paint chip, exit the collection skin. Fitted wheels use
  // separate face colors, so leave their fallback rim color untouched.
  const paint = { body: pair.body, skin: "factory" };
  // Work from the applied axles on every preview. Re-selecting the saved
  // pair must restore the same reference for the garage dirty check.
  const { wheels } = applied;
  if (!wheels) return { ...paint, rimColor: pair.rim };
  if (wheels.front.face === pair.rim && wheels.rear.face === pair.rim) return { ...paint, wheels };
  return { ...paint, wheels: {
    front: { ...wheels.front, face: pair.rim },
    rear: { ...wheels.rear, face: pair.rim },
  } };
}
