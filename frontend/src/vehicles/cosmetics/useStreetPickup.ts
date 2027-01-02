import { useLayoutEffect, useRef, type RefObject } from "react";
import { useThree } from "@react-three/fiber";
import type { Object3D } from "three";
import { fitStreetPickup, streetDrop } from "../tools/streetPickup";
import { streetPickup } from "./streetParts";
import { useStreetParts } from "./useStreetParts";

// The turntable owns the draft. A parked truck or a local driver gets the
// selected copy's applied setup. Paint is fitted first so the skirts can match.
export function useStreetPickup(root: Object3D, id: string, paintKey: string,
    steering?: Object3D, previewLamps?: RefObject<Object3D | null>) {
  const parts = useStreetParts(id, !steering);
  const invalidate = useThree(s => s.invalidate);
  const ride = useRef<{ stockY: number; drop: number } | null>(null);
  useLayoutEffect(() => {
    if (!streetPickup(id)) return;
    const stockY = root.position.y;
    const restore = fitStreetPickup(root, id, parts, steering, previewLamps?.current ?? undefined);
    if (!restore) return;
    if (steering && parts.lowered) ride.current = { stockY, drop: streetDrop(id) };
    invalidate();
    return () => {
      ride.current = null;
      restore();
      root.position.y = stockY;
      invalidate();
    };
  }, [root, id, parts, steering, previewLamps, paintKey, invalidate]);
  return ride;
}
