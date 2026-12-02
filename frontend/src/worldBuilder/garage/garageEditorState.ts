import { create } from "zustand";
import type { GaragePropId } from "../../game/preview/garageServiceLayout";

type GarageEditor = {
  page: "projects" | "room" | null;
  selected: GaragePropId | null;
  cameraProp: GaragePropId | null;
};

export const useGarageEditor = create<GarageEditor>(() => ({
  page: null, selected: null, cameraProp: null,
}));

export function openGarageRoom() {
  useGarageEditor.setState({ page: "room", selected: null, cameraProp: null });
}

export function selectGarageProp(id: GaragePropId, reframe = true) {
  useGarageEditor.setState(reframe ? { selected: id, cameraProp: id } : { selected: id });
}
