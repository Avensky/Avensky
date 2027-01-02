import { createContext, useContext, useSyncExternalStore } from "react";
import { activeMenuDevice } from "../../controls/activeMenuDevice";
import type { MenuInputDevice } from "../../controls/inputDevice";
import { resolveMenuInputDevice } from "../../controls/inputDevice";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";

export const MenuInputDeviceContext = createContext<MenuInputDevice | undefined>(undefined);

// A footer or shortcut row owns input changes for all of its glyphs.
// Standalone controls still follow the saved preference and browser activity.
const skip = () => () => {};
const preference = () => usePreferencesStore.getState().inputDevice;
const initialPreference = () => usePreferencesStore.getInitialState().inputDevice;
const automatic = () => "browser" as const;
const inactive = () => null;

export function useMenuInputDevice() {
  const inherited = useContext(MenuInputDeviceContext);
  const choice = useSyncExternalStore(
    inherited ? skip : usePreferencesStore.subscribe,
    inherited ? automatic : preference,
    inherited ? automatic : initialPreference,
  );
  const followActivity = !inherited && choice === "browser";
  const activity = useSyncExternalStore(
    followActivity ? activeMenuDevice.subscribe : skip,
    followActivity ? activeMenuDevice.getState : inactive,
    followActivity ? activeMenuDevice.getInitialState : inactive,
  );
  return inherited ?? activity ?? resolveMenuInputDevice(choice);
}
