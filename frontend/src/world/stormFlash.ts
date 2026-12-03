import { createContext, type RefObject } from "react";

// The city owns one mutable flash per scene. The sky, lights and water read
// the same event before rendering, without ticking React or an editor preview.
export class StormFlash {
  x = 0;
  z = 0;
  level = 0;

  set(x = 0, z = 0, level = 0) {
    this.x = x;
    this.z = z;
    this.level = level;
  }
}
export const StormFlashContext = createContext<RefObject<StormFlash> | null>(null);
