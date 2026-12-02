import { create } from "zustand";
import type { V3 } from "../document/layoutDocument";

export type WorldCameraPose = { position: V3; target: V3; framing?: { x: number; y: number } };

/** Transient editing focus. Physical membership lives in the saved document. */
export const useWorldEditorNavigation = create<{
  scopeId: string | null;
  restoreCamera: boolean;
  cameraBookmarks: Record<string, WorldCameraPose>;
  reset: () => void;
}>(set => ({ scopeId: null, restoreCamera: true, cameraBookmarks: {},
  reset: () => set({ scopeId: null, restoreCamera: true }) }));
