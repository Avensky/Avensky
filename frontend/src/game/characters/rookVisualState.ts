import { create } from "zustand";
import type { CharacterChoice } from "./characterCatalog";
import type { RookWardrobe } from "./rookWardrobe";
import { getWardrobeGarment } from "./wardrobeGarments";

type ConfirmedFit = { outfit: string; wardrobe?: RookWardrobe };

// The installed asset is the initial catalog. Once the active garage/roster
// preview settles, its accepted actor determines which controls are available.
// This is transient presentation state, never part of CharacterChoice or saves.
const useRookVisualState = create<{ dorian: boolean; fit?: ConfirmedFit }>(() => ({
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

/** Only the visible, prepared Wardrobe actor can confirm a donor or explicit layer selection. */
export function confirmRookWardrobe(outfit: string, wardrobe?: RookWardrobe) {
  const fit = { outfit, wardrobe };
  useRookVisualState.setState({ fit });
  return () => {
    if (useRookVisualState.getState().fit === fit) useRookVisualState.setState({ fit: undefined });
  };
}

function matchesConfirmedFit(choice: CharacterChoice | undefined, fit?: ConfirmedFit) {
  if (choice?.id !== "jules-okafor" || (!choice.rookWardrobe && !getWardrobeGarment(choice.outfit)?.nativeRig)) return true;
  return fit?.outfit === choice.outfit && fit.wardrobe === choice.rookWardrobe;
}

export function useConfirmedRookFit(choice?: CharacterChoice) {
  return useRookVisualState(state => matchesConfirmedFit(choice, state.fit));
}

export function hasConfirmedRookFit(choice: CharacterChoice) {
  return matchesConfirmedFit(choice, useRookVisualState.getState().fit);
}
