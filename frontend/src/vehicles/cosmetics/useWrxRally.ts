import { useGarageCopyKey } from "./useGarageCopyKey";
import { stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { useMemo } from "react";
import { create } from "zustand";
import { useSocialStore } from "../../store/social/socialStore";
import { roadMetadata } from "../stagingTestVehicles";
import { fullRally, rallyDonor, rallyKey, readRally, saveRally, type WrxRallyChoice } from "./wrxRallyChoice";

const useRally = create<Record<string, WrxRallyChoice>>(() => ({}));

export function useWrxRallyChoice(id: string) {
  const owner = useSocialStore(s => s.view?.profile.id ?? s.profileOwner);
  const donor = rallyDonor(id, roadMetadata.get(id)?.sha256);
  const key = useGarageCopyKey(id, owner && donor ? rallyKey(id, owner) : "");
  // A read-only staging review has no player. Preview the installed kit
  // without minting a storage key or overriding a player's saved setup.
  const preview = useMemo(() => {
    if (owner || !donor || !stagingAssetsEnabled || typeof window === "undefined") return false;
    const query = new URLSearchParams(window.location.search);
    return query.get("vehicle-review") === id && query.get("rally") === "full";
  }, [id, owner, donor]);
  const saved = useMemo(() => readRally(key), [key]);
  const choice = useRally(s => s[key] ?? saved);
  function change(next: WrxRallyChoice) {
    if (!key) return;
    useRally.setState({ [key]: next });
    saveRally(key, next);
  }
  return { choice: preview ? fullRally : choice, change, key };
}
