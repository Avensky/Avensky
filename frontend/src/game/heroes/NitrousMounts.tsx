import { useLayoutEffect } from "react";
import { GameButton } from "../../components/GameButton";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { hasCargoFit } from "../../vehicles/nitrousFits";
import { useKits } from "../../vehicles/nitrousInventory";
import { setCabinLayout, useCabinLayout } from "./cabinLayout";
import { NitrousKit } from "./NitrousKit";
import { Tick } from "./VehiclePanelPaint";
import { useVehicleStudioStore } from "./vehicleStudioStore";

export type NitrousEditor = {
  appearance: HeroAppearance;
  draft: HeroAppearance | null;
  tryLook: (next: HeroAppearance | null) => void;
  apply: (patch: Partial<HeroAppearance>) => void;
  canSave: boolean;
  previewOnly: boolean;
};

// The BRZ trunk is part of the saved build. Seat and cargo racks use the
// separate, device-local inventory that also supplies the next drive.
function TrunkMount({ appearance, draft, tryLook, apply, canSave, previewOnly }: NitrousEditor) {
  const color = useKits(state => state.brz.style.color);
  const detail = useVehicleStudioStore(state => state.detail);
  const installed = appearance.trunkProp ?? "factory";
  const selected = draft?.trunkProp ?? installed;
  const changed = selected !== installed;
  useLayoutEffect(() => {
    const { parts, setPart } = useVehicleStudioStore.getState();
    if (!parts.trunk) setPart("trunk", true);
    return () => {
      if (!parts.trunk) setPart("trunk", false);
      tryLook(null);
    };
  }, [tryLook]);

  return <>
    <div className="look-palette" style={{display:"grid"}} role="group" aria-label="Trunk bottle"
      data-controller-row data-controller-columns="1">
      <strong>Trunk</strong>
      {(["factory", "blue-bottle"] as const).map(id =>
        <GameButton key={id} variant="custom" data-trunk-prop={id} disabled={!canSave}
          aria-pressed={selected === id} style={{padding:"6px 26px"}}
          onPress={() => tryLook(id === installed ? null : {...appearance, trunkProp:id})}>
          {id === "blue-bottle" ? color + " nitrous bottle" : selected === "blue-bottle" ? "Remove trunk bottle" : "Empty (factory)"}
          {installed === id && <Tick/>}
        </GameButton>)}
    </div>
    <GameButton variant="custom" className="look-link" data-controller-row aria-pressed={detail === "aero"}
      onPress={() => useVehicleStudioStore.getState().focusDetail(detail === "aero" ? null : "aero")}>
      {detail === "aero" ? "Whole car" : "Inspect trunk"}
    </GameButton>
    <div className="look-actions look-commit" data-controller-row>
      <GameButton variant="custom" onPress={() => tryLook(null)} disabled={!changed}>Discard</GameButton>
      <GameButton variant="custom" disabled={!changed || !canSave} onPress={() => {
        if (!changed || !canSave) return;
        apply({trunkProp:selected});
        tryLook(null);
      }}>{previewOnly ? "Apply preview" : "Apply"}</GameButton>
    </div>
  </>;
}

export function NitrousMounts({ vehicle, editor }: { vehicle: string; editor: NitrousEditor }) {
  const layout = useCabinLayout(state => state[vehicle]);
  const cargo = hasCargoFit(vehicle);
  const seat = vehicle === "brz" ? "passenger seat" : "rear bench";
  const compartment = vehicle === "sierra" ? "Pickup bed"
    : vehicle === "timecar" || vehicle === "enforcer" ? "Front compartment" : "Cargo area";
  if (!layout) return null;
  return <div className="look-menu look-options" data-editor="nitrous">
    {vehicle === "brz" && <TrunkMount {...editor}/>}
    <div className="look-palette" style={{display:"grid"}} data-controller-row data-controller-columns="1">
      <strong>{cargo ? compartment : vehicle === "brz" ? "Passenger seat" : "Rear bench"}</strong>
      {(cargo ? ["empty", "bottle"] as const : ["seat", "empty", "bottle", "pair"] as const).map(choice =>
        <GameButton key={choice} variant="custom" disabled={!editor.canSave} aria-pressed={layout === choice}
          onPress={() => setCabinLayout(vehicle, choice)}>
          {choice === "seat" ? (layout === "seat" ? "Factory " : "Restore ") + seat :
            choice === "empty" && cargo ? (layout === "bottle" ? "Remove nitrous bottle" : "Empty cargo mount") :
            choice === "empty" ? (layout === "bottle" || layout === "pair" ? "Remove bottles · leave empty" : "Empty space") :
            choice === "bottle" ? "One nitrous bottle" : "Two nitrous bottles"}
          {layout === choice && <Tick/>}
        </GameButton>)}
      <small>Saved on this device for your next practice drive.</small>
    </div>
    <NitrousKit id={vehicle} disabled={!editor.canSave}/>
  </div>;
}
