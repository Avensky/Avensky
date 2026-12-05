import { create } from "zustand";
import type { GarageObjectId } from "../../game/preview/garageServiceLayout";

type GarageEditor = {
  page: "projects" | "room" | null;
  selected: GarageObjectId | null;
  cameraProp: GarageObjectId | null;
};

export const useGarageEditor = create<GarageEditor>(() => ({
  page: null, selected: null, cameraProp: null,
}));

export function openGarageRoom() {
  useGarageEditor.setState({ page: "room", selected: null, cameraProp: null });
}

export function selectGarageProp(id: GarageObjectId, reframe = true) {
  useGarageEditor.setState(reframe ? { selected: id, cameraProp: id } : { selected: id });
}
