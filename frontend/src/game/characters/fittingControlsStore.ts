import { create } from "zustand";

export const FITTING_TURN_STEP = Math.PI / 12;

export const useFittingTurnStore = create(() => ({
  characterYaw: 0,
  garageYaw: 0,
  dragging: false,
  suppressClickUntil: 0,
}));

export const turnCharacter = (direction: -1 | 1, radians = FITTING_TURN_STEP) =>
  useFittingTurnStore.setState(state => ({ characterYaw: state.characterYaw + direction * radians }));

export const turnGarage = (direction: -1 | 1, radians = FITTING_TURN_STEP) =>
  useFittingTurnStore.setState(state => ({ garageYaw: state.garageYaw + direction * radians }));
