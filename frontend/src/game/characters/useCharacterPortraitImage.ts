import { useCallback, useSyncExternalStore } from "react";
import { peekCharacterPortrait, subscribeCharacterPortrait } from "./bakeCharacterPortrait";

const emptyImage = () => null;

export function useCharacterPortraitImage(key: string) {
  const subscribe = useCallback((listener: () => void) =>
    key ? subscribeCharacterPortrait(key, listener) : () => {}, [key]);
  return useSyncExternalStore(subscribe, () => key ? peekCharacterPortrait(key) : null, emptyImage);
}
