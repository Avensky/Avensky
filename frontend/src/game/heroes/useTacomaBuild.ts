import { useMemo, useRef, useState } from "react";
import { useSocialStore } from "../../store/social/socialStore";
import { garageCopyKey } from "../../net/garageCopyContext";
import { buildLabel, isTacomaConversion, tacomaBase, tacomaConversions } from "../../vehicles/fleetFamilies";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import type { VehicleEntry } from "../alpha/vehicleDirectory";
import { fittedTacoma, garageVehicles } from "./garageAccess";
import { installedConversion } from "../../vehicles/tacomaBaja";
import { placeInBay, projectedVehicle } from "../preview/garageProjection";
import { claimGarageBuild, type BuildOffer } from "./garageBuilds";

export { tacomaBase, isTacomaConversion };

export function useTacomaBuild(
  choice: StagingTestVehicle | undefined, entries: readonly VehicleEntry[],
  offers: readonly BuildOffer[], review: boolean,
) {
  const profile = useSocialStore(s => review ? undefined : s.view?.profile);
  const titles = useSocialStore(s => review ? undefined : garageVehicles(s));
  const garage = profile?.progression?.garage_collection;
  const owner = profile?.id, slot = profile?.active_character_id;
  const copy = garage?.active[tacomaBase] ?? 1;
  const scope = JSON.stringify([review,owner,slot,copy]);
  const career = !!titles;
  const active = !!choice && isTacomaConversion(choice.id) && !!installedConversion(tacomaBase) &&
    entries.some(item => item.id === tacomaBase) && (!titles || titles.includes(tacomaBase)) &&
    (!!installedConversion(choice.id) || (career && garage?.fitted?.[tacomaBase] === choice.id));
  const choices = active ? tacomaConversions.flatMap(id => {
    const claimed = entries.some(item => item.id === id) && (!titles || titles.includes(id));
    const available = claimed || offers.some(o => o.base === tacomaBase && o.item.id === id);
    return available && installedConversion(id) ? [{id, label:buildLabel(id)!, claimed}] : [];
  }) : [];

  // A full-garage test account has no ownership ledger to edit. Keep its
  // preference scoped like trial paint. Public review never reads or writes it.
  const key = !career && owner && slot && !review ?
    garageCopyKey(tacomaBase, "avensky.tacoma.1." + scope) : "";
  const local = useMemo(() => {
    try { return key && localStorage.getItem(key); } catch { return null; }
  }, [key]);
  const [preview, setPreview] = useState<{scope:string; id:string}>();
  const [status, setStatus] = useState({scope:"", pending:false, message:""});
  const sending = useRef(false);
  const requested = titles ? fittedTacoma(garage,titles)?.id :
    preview?.scope === scope ? preview.id : choice?.id === tacomaBase ? local : choice?.id;
  const selected = choices.find(row => row.claimed && row.id === requested)?.id ?? (career ? undefined : tacomaBase);
  const unavailable = active && !selected;
  // Stock is a preview until the owner explicitly fits a replacement.
  const truck = active ? installedConversion(selected ?? tacomaBase) : choice;

  async function fit(id: string) {
    if (!active || sending.current || id === selected || !choices.some(row => row.id === id)) return;
    if (!career) {
      if (key) try { localStorage.setItem(key,id); } catch { /* Session only. */ }
      // A full-garage tester has no server fit receipt. Only update a Tacoma
      // already in this driver's bay, never materialize one just by browsing.
      const bay = !review && projectedVehicle();
      if (bay && bay.owner === owner && bay.career === slot && isTacomaConversion(bay.craft?.id))
        placeInBay(id,installedConversion(id));
      setPreview({scope,id});
      return;
    }
    if (!owner || !slot || !garage) {
      setStatus({scope,pending:false,message:"Reconnect to fit this Tacoma."});
      return;
    }
    sending.current = true;
    setStatus({scope,pending:true,message:"Fitting " + buildLabel(id) + "…"});
    try {
      const ok = await claimGarageBuild(owner,slot,id,copy);
      setStatus({scope,pending:false,message:ok ? "" : "Your garage changed. Check the active truck."});
    } catch (error) {
      setStatus({scope,pending:false,message:error instanceof Error ? error.message : "Could not fit this build."});
    } finally {
      sending.current = false;
    }
  }
  return {active,truck,choices,fit,unavailable,pending:status.pending && active,
    message:(status.scope === scope && active && status.message) ||
      (unavailable ? "Saved build unavailable. Showing stock. Fit a build to drive." : "")};
}
