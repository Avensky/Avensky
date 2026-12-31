import { useEffect, useRef } from "react";
import { useMissionRadioStore } from "../../store/missions/missionRadioStore";
import { useSocialStore } from "../../store/social/socialStore";
import { formatAvenBits } from "./hubQuestModel";
import { haulingOffers, liters } from "./jobsModel";

export function HaulPaymentNotice() {
  const profile = useSocialStore(s => s.view?.profile);
  const career = profile && `${profile.id}:${profile.active_character_id ?? ""}`;
  const receipt = profile?.progression?.hauling?.last_receipt;
  const seen = useRef<{ career: typeof career; id?: string }>(undefined);
  useEffect(() => {
    const id = receipt && `hauling:${receipt.order}:${receipt.sequence}`;
    const previous = seen.current;
    seen.current = { career, id: id ?? undefined };
    if (!receipt || !id || !previous || previous.career !== career || previous.id === id) return;
    const contract = haulingOffers.find(offer => offer.id === receipt.offer)?.title ?? "Hauling contract";
    useMissionRadioStore.getState().publish({
      id,
      title: `+${formatAvenBits(receipt.avb)} · ${contract}`,
      message: `${liters(receipt.liters)} delivered${receipt.complete ? " · Contract complete" : ""}.`,
      kind: receipt.complete ? "complete" : "update",
    });
  }, [career, receipt]);
  return null;
}
