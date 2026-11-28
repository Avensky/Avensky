import bareArm from "./bodyArt/tattoo-none.webp";
import twinBands from "./bodyArt/tattoo-twin-band.webp";
import "./tattooPreview.css";

/** Offline crops of the reference actor, rendered with the live upper-arm tattoo shader. */
export function TattooPreview({ tattoo }: { tattoo: string }) {
  return <img className="wardrobe-tattoo-preview" data-tattoo-preview={tattoo}
    src={tattoo === "twin-band" ? twinBands : bareArm} alt="" aria-hidden="true"
    width="384" height="288" loading="lazy" decoding="async" draggable={false} />;
}
