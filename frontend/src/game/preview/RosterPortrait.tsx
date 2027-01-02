import { useState } from "react";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { rosterPortraitPath, VEHICLE_PORTRAIT } from "./vehiclePortraitFrame.ts";

type Props = {
  id: string;
  localSrc?: string;
  alt?: string;
  className?: string;
  fallback?: string;
  customSrc?: string;
  onCustomError?: (src: string) => void;
};

// The current selection owns both the source URL and its failure state. Never
// substitute an atlas neighbor or an older view for a missing private release.
export function RosterPortrait({id, localSrc, alt = "", className, fallback, customSrc, onCustomError}: Props) {
  const [failed, setFailed] = useState<string>();
  const path = rosterPortraitPath(id);
  const factory = stagingAssetsEnabled ? (assetAvailable(path) ? assetUrl(path) : undefined) : localSrc;
  const src = customSrc || factory;
  // A decorative fallback must not change a parent button's text or heading.
  if (!src || src === failed) return <span className="hero-portrait-fallback" aria-hidden="true"
    data-portrait-placeholder={fallback || alt || "—"} />;
  return <img key={src} src={src} className={className} alt={alt}
    data-roster-portrait={customSrc ? undefined : id}
    width={VEHICLE_PORTRAIT.width} height={VEHICLE_PORTRAIT.height} decoding="async" draggable={false}
    onError={() => customSrc && onCustomError ? onCustomError(src) : setFailed(src)} />;
}
