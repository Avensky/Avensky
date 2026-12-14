import { useState, type ReactNode } from "react";
import { ColorSwatch } from "../../components/menus/ColorSwatch";
import { apparelGarmentArt } from "./apparelArt";
import { type CharacterLook } from "./characterCatalog";
import { clothingColors, isUnderwearPiece, underwearColors, type ClothingPiece } from "./clothingPieces";
import { WardrobeThumbnail, type WardrobeTilePreview } from "./WardrobeThumbnail";
import "./apparelItemArt.css";

type Tile = {
  id: string;
  preview?: WardrobeTilePreview;
  pieces?: "outfit" | readonly ClothingPiece[];
  selected?: boolean;
  rookLayer?: { id: string };
  color?: string;
  accent?: string;
};

function tileColors(item: Tile, look: CharacterLook) {
  if (item.rookLayer) return item;
  if (item.pieces === "outfit") {
    return item.selected ? { color: look.fabric, accent: look.trim } : item;
  }
  const piece = item.pieces?.[0];
  if (!piece) return item;
  if (isUnderwearPiece(piece) && item.id === `underwear-${piece}`) return underwearColors(look, piece);
  // Selected stock pieces can use the bundled outfit's dye key. Other tiles
  // must read their own saved dye, even when a different piece is being worn.
  const dye = item.selected ? clothingColors(look, piece) : look.appearance.item_colors?.[`${item.id}:${piece}`];
  const fabric = dye?.color ?? (look.appearance.color !== "original" ? look.fabric : item.color);
  return { color: fabric ?? dye?.accent, accent: dye?.accent ?? item.accent };
}

export function ApparelItemArt({ item, look, children }: { item: Tile; look: CharacterLook; children: ReactNode }) {
  const art = apparelGarmentArt(item.id);
  const [failed, setFailed] = useState("");
  const colors = tileColors(item, look);
  return <>
    {art && art !== failed
      ? <img className="apparel-garment-art" src={art} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(art)} />
      : item.preview ? <WardrobeThumbnail preview={item.preview}>{children}</WardrobeThumbnail> : children}
    {colors.color && <span className="apparel-tile-dye" title={`Fabric ${colors.color}`}>
      <ColorSwatch color={colors.color} accent={colors.accent} />
    </span>}
  </>;
}
