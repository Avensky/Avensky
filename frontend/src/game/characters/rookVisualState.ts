import { create } from "zustand";

// The installed asset is the initial catalog. Once the active garage/roster
// preview settles, its accepted actor determines which controls are available.
// This is transient presentation state, never part of CharacterChoice or saves.
const useRookVisualState = create<{ dorian: boolean }>(() => ({
  dorian: typeof __ROOK_DORIAN_ENABLED__ !== "undefined" && __ROOK_DORIAN_ENABLED__,
}));

export function rookDorianEnabled(characterId: string) {
  return characterId === "jules-okafor" && useRookVisualState.getState().dorian;
}

export function useRookDorian(characterId: string) {
  return useRookVisualState(state => characterId === "jules-okafor" && state.dorian);
}

export function commitRookVisual(dorian: boolean) {
  if (useRookVisualState.getState().dorian !== dorian) useRookVisualState.setState({ dorian });
}
