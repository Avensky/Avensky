import { useEffect, useState } from "react";
import { RepeatWrapping, Texture, TextureLoader } from "three";
import streetScanUrl from "../../assets/worlds/asphalt-02-surface.webp";

// A single linear-data texture holds the three-metre Asphalt 02 scan.
// Red contains sRGB luminance, green/blue its normal XY, and alpha roughness.
export function useStreetScan(enabled: boolean) {
  const [ready, setReady] = useState<Texture | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const scan = new TextureLoader().load(streetScanUrl, () => {
      if (active) setReady(scan);
    });
    scan.wrapS = scan.wrapT = RepeatWrapping;
    scan.anisotropy = 4;
    return () => {
      active = false;
      scan.dispose();
      setReady(null);
    };
  }, [enabled]);
  return enabled ? ready : null;
}
