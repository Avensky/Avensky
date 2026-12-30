import { create } from "zustand";
import type { SurfaceManifest } from "./regionalSurface";

export const useLoganRide = create<{
  view?: "cab" | "outside";
  manifest?: SurfaceManifest;
  driver?: string;
}>(() => ({}));
export const leaveTrolley = () => useLoganRide.setState({}, true);
