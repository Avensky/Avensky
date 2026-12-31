import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { snapshotEntity, useNetworkStore } from "../../store/session/networkStore";
import { canUseDeviceCharacter, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import type { CharacterLook } from "../characters/characterCatalog";
import type { DriverAppearance } from "../characters/driverAppearance";
import { hubCharacterChoice, hubCharacterLook } from "./hubCharacterLook";
import { useLocalCharacter } from "../characters/deviceCharacter";
import { useHubStore } from "./hubStore";

export function useHubAvatarLook(id: string, appearance?: DriverAppearance, authoredLook?: CharacterLook) {
  const playerId = useNetworkStore(s => s.playerId);
  const networkAppearance = useNetworkStore(useShallow(s => snapshotEntity(s.snapshot, id)?.driver));
  const authoritative = useHubStore(s => s.characters[id]);
  const device = useSocialStore(s => id === playerId && !authoredLook && canUseDeviceCharacter(s));
  const saved = useLocalCharacter(device);
  const equipped = useSocialStore(s => id === playerId ? selectEquippedCharacter(s) : undefined);
  const local = id === playerId && !authoredLook ? equipped ?? saved : undefined;
  const driver = appearance ?? networkAppearance;
  const choice = useMemo(() => hubCharacterChoice({ authoritative, local, appearance: driver }), [authoritative, local, driver]);
  const look = useMemo(() => authoredLook ?? hubCharacterLook(choice,
    choice === authoritative || choice === local ? undefined : driver), [authoredLook, choice, authoritative, local, driver]);
  return { look, local: id === playerId && !authoredLook };
}
