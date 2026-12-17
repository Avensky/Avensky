import rookOutfits from "./apparelArt/rook-outfits.webp?no-inline";
import rookMiddle from "./apparelArt/rook-middle.webp?no-inline";
import rookOuter from "./apparelArt/rook-outer.webp?no-inline";
import rookOverwear from "./apparelArt/rook-overwear.webp?no-inline";
import outfits from "./apparelArt/outfits.webp";
import underwear from "./apparelArt/underwear.webp";
import inner from "./apparelArt/inner.webp";
import middle from "./apparelArt/middle.webp";
import outer from "./apparelArt/outer.webp";
import overwear from "./apparelArt/overwear.webp";
import lacedBodice from "./apparelArt/laced-bodice.webp";
import sweetheart from "./apparelArt/sweetheart.webp";
import ruffled from "./apparelArt/ruffled.webp";
import underbust from "./apparelArt/underbust.webp";
import highCollar from "./apparelArt/high-collar.webp";

export const apparelLayerArt = {
  Outfits: outfits,
  Underwear: underwear,
  Inner: inner,
  Middle: middle,
  Outer: outer,
  Overwear: overwear,
} as const;

export const rookLayerArt: Partial<Record<keyof typeof apparelLayerArt, string>> = {
  Outfits: rookOutfits,
  Middle: rookMiddle,
  Outer: rookOuter,
  Overwear: rookOverwear,
};

const garmentArt: Readonly<Partial<Record<string, string>>> = {
  "gothic-01": lacedBodice,
  "gothic-02": sweetheart,
  "gothic-03": ruffled,
  "gothic-04": underbust,
  "gothic-05": highCollar,
};

export function apparelGarmentArt(id: string): string | undefined {
  return garmentArt[id];
}
