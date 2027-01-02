import { useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import type { Object3D } from "three";
import { mountLandscaping } from "../tools/landscapeKit.ts";
import { fitStreetPickup, streetDrop } from "../tools/streetPickup";
import { streetPickup } from "./streetParts";
import { useStreetParts } from "./useStreetParts";

// The turntable owns the draft. A parked truck or a local driver gets the
// selected copy's applied setup. Paint is fitted first so the skirts can match.
export function useStreetPickup(root: Object3D, id: string, paintKey: string, steering?: Object3D) {
  const parts = useStreetParts(id, !steering);
  const invalidate = useThree(s => s.invalidate);
  const ride = useRef<{ stockY: number; drop: number } | null>(null);
  useLayoutEffect(() => {
    if (!streetPickup(id)) return;
    const stockY = root.position.y;
    const restore = fitStreetPickup(root, id, parts, steering);
    if (!restore) return;
    if (steering && parts.lowered) ride.current = { stockY, drop: streetDrop(id) };
    invalidate();
    return () => {
      ride.current = null;
      restore();
      root.position.y = stockY;
      invalidate();
    };
  }, [root, id, parts, steering, paintKey, invalidate]);
  // Attach to the chassis before the exterior portrait is captured.
  // The bed may be loaded even when the street kit has no other parts.
  useLayoutEffect(()=>{
    if (!parts.landscaping || parts.cover) return;
    const load=mountLandscaping(root,id);
    if (!load) return;
    invalidate();
    return ()=>{ load.dispose(); invalidate(); };
  },[root,id,parts.landscaping,parts.cover,invalidate]);
  return ride;
}
