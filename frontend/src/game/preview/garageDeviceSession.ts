import { useSocialStore } from "../../store/social/socialStore";
import { create } from "zustand";

type Session = { owner: string; token: object; presented: boolean; activity: string };
type DeviceSession = { active: Session | null; returning: string | null };
export const useGarageDeviceSession = create<DeviceSession>(() => ({ active: null, returning: null }));

export function beginGarageDevice(owner: string, token: object) {
  useGarageDeviceSession.setState({ active: { owner, token, presented: false, activity: "" }, returning: null });
}
export function presentGarageDevice(token: object) {
  useGarageDeviceSession.setState(state => state.active?.token === token
    ? { active: { ...state.active, presented: true } } : state);
}
export function updateGarageDeviceActivity(token: object, activity: string) {
  useGarageDeviceSession.setState(state => state.active?.token === token && state.active.activity !== activity
    ? { active: { ...state.active, activity } } : state);
}
export function endGarageDevice(token: object, returnedToRoom: boolean) {
  useGarageDeviceSession.setState(state => state.active?.token === token
    ? { active: null, returning: returnedToRoom && state.active.presented ? state.active.owner : null } : state);
}
export function finishGarageDeviceReturn(owner: string) {
  useGarageDeviceSession.setState(state => state.returning === owner ? { returning: null } : state);
}

/** The same career owns the menu actor, the bay display and device gestures. */
export function useGarageOwner() {
  return useSocialStore(({ view }) => {
    const profile = view?.profile;
    return profile ? JSON.stringify([profile.id, profile.active_character_id]) : "local";
  });
}
