import paintBooks from "./factoryPaint.json" with { type: "json" };
import type { HeroAppearance } from "./heroLoadouts";

// Renderer recipes are art direction, not manufacturer colorimetry or mixing formulas.
const paintRecipes = {
  solid: ["Solid gloss", "gloss", .06],
  pearl: ["Pearl", "high-gloss", .33],
  metallic: ["Metallic", "metallic", .48],
  mica: ["Mica", "high-gloss", .41],
  tintcoat: ["Tintcoat", "high-gloss", .28],
  shift: ["Color shift", "high-gloss", .47],
  matte: ["Matte metallic", "matte", .39],
} as const;

function makeBook([key, book]: [string, typeof paintBooks[keyof typeof paintBooks]]) {
  const colors = book.colors.map(([code, name, body, effect, alternate]) => {
    const [label, finish, metallic] = paintRecipes[effect as keyof typeof paintRecipes];
    return { key, code, name, body, label, finish, metallic, alternate };
  });
  return { ...book, key, colors };
}
export const factoryBooks = Object.entries(paintBooks).map(makeBook);
export function palettesFor(vehicle: string) {
  return factoryBooks.filter(book => book.key === vehicle || (vehicle === "brz" && book.key === "frs"));
}
export function factoryMatch(vehicle: string, look: HeroAppearance) {
  if (look.skin !== "factory") return;
  // Existing saves store the rendered recipe. A custom finish must clear the OEM label.
  for (const book of palettesFor(vehicle)) {
    const match = book.colors.find(item => item.body === look.body.toLowerCase() &&
      item.finish === look.finish && Math.abs(item.metallic - look.metallic) < .001);
    if (match) return match;
  }
}
