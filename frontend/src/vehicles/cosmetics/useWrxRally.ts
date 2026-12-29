import { useMemo } from "react";
import { create } from "zustand";
import { useSocialStore } from "../../store/social/socialStore";
import { roadMetadata } from "../stagingTestVehicles";
import { rallyDonor, rallyKey, readRally, saveRally, type WrxRallyChoice } from "./wrxRallyChoice";

const useRally = create<Record<string, WrxRallyChoice>>(() => ({}));

export function useWrxRallyChoice(id: string) {
  const owner = useSocialStore(s => s.view?.profile.id ?? s.profileOwner);
  const key = owner && rallyDonor(id, roadMetadata.get(id)?.sha256) ? rallyKey(id, owner) : "";
  const saved = useMemo(() => readRally(key), [key]);
  const choice = useRally(s => s[key] ?? saved);
  function change(next: WrxRallyChoice) {
    if (!key) return;
    useRally.setState({ [key]: next });
    saveRally(key, next);
  }
  return { choice, change, key };
}
