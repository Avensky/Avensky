import { create } from "zustand";
import { nextDrivingView } from "../../utils/drivingViews";

export const cameras = [
  "GALLERY",
  "DEFAULT",
  "FIRST_PERSON",
  "BIRDS_EYE",
] as const;
export type Camera = (typeof cameras)[number];

interface GameState {
  camera: Camera;
  setCamera: (camera: Camera) => void;
  cycleCamera: () => void;
  rotatingCamera: number;
  setRotatingCamera: (angle: number) => void;
  editor: boolean;
  setEditor: (value: boolean) => void;
  sound: boolean;
}

export const useGameStore = create<GameState>((set) => ({
  camera: cameras[0],
  setCamera: (camera) => set({ camera }),
  cycleCamera: () => set((state) => ({ camera: nextDrivingView(state.camera) })),
  rotatingCamera: 0,
  setRotatingCamera: (rotatingCamera) => set({ rotatingCamera }),
  editor: false,
  setEditor: (editor) => set({ editor }),
  sound: true,
}));
