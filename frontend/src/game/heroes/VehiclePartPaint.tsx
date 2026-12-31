import { useLayoutEffect, useState } from "react";
import { GameButton } from "../../components/GameButton";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { partColors, type PartColor } from "../../vehicles/cosmetics/partPaint";
import type { VehicleDetail } from "../preview/vehicleDetailViews";
import { PaintSwatches } from "./VehiclePanelPaint";
import { useVehicleStudioStore } from "./vehicleStudioStore";

const parts: Record<PartColor, { title: string; shot: VehicleDetail }> = {
  leftDoorColor: { title: "Left door", shot: "leftDoor" },
  rightDoorColor: { title: "Right door", shot: "rightDoor" },
  frontBumperColor: { title: "Front bumper", shot: "frontBumper" },
  rearBumperColor: { title: "Rear bumper", shot: "rearBumper" },
  mirrorCapsColor: { title: "Mirror caps", shot: "mirrorCaps" },
  roofColor: { title: "Roof", shot: "roof" },
  spoilerColor: { title: "Spoiler", shot: "spoiler" },
};

export function VehiclePartPaint({vehicle, current, applied, bodyColor, presets, disabled, preview}: {
  vehicle: string;
  current: HeroAppearance;
  applied: HeroAppearance;
  bodyColor: string;
  presets: readonly { label: string; color: string }[];
  disabled: boolean;
  preview: (patch: Partial<HeroAppearance>) => void;
}) {
  const available = partColors(vehicle);
  const [selection, select] = useState<PartColor>("leftDoorColor");
  const selected = available.includes(selection) ? selection : available[0];
  const shot = parts[selected]?.shot;
  const detail = useVehicleStudioStore(s => s.detail);
  useLayoutEffect(() => {
    if (shot) useVehicleStudioStore.getState().focusDetail(shot, true);
  }, [shot]);
  if (!selected) return null;
  const { title } = parts[selected];
  const inherits = selected === "spoilerColor" ? "Trunk" : "Body";
  const fallback = (key: PartColor) => key === "spoilerColor" && current.trunkColor?.startsWith("#")
    ? current.trunkColor : bodyColor;
  const sample = (key: PartColor) => current[key]?.startsWith("#") ? current[key] : fallback(key);
  const value = current[selected] ?? "factory";
  const label = "Match " + inherits.toLowerCase();
  const camaroRoof = vehicle === "camaro" && selected === "roofColor";
  const name = value === "factory" ? label : presets.find(p => p.color === value)?.label ?? value.toUpperCase();
  return <>
    <div className="look-palette panel-channel paint-parts" role="group" aria-label="Paintable parts"
      data-controller-row data-controller-columns="2">
      {available.map(key => <GameButton key={key} variant="custom" data-paint-part={key}
        aria-pressed={selected === key} onPress={() => select(key)}>
        <i aria-hidden="true" style={{ backgroundColor: sample(key) }}/>{parts[key].title}
      </GameButton>)}
    </div>
    {camaroRoof && <div className="look-palette" role="group" aria-label="Roof style" data-controller-row>
      {(["factory","solid"] as const).map(roofStyle =>
        <GameButton key={roofStyle} variant="custom" disabled={disabled}
          aria-pressed={(current.roofStyle ?? "factory") === roofStyle}
          onPress={() => preview({roofStyle})}>
          {roofStyle === "solid" ? "Solid roof" : "Glass sunroof"}
        </GameButton>)}
    </div>}
    <PaintSwatches name={title + " color"} value={value} applied={applied[selected] ?? "factory"}
      sample={sample(selected)} presets={presets} disabled={disabled}
      factoryLabel={label} factoryChip={inherits} factoryColor={fallback(selected)}
      onChange={color => preview({[selected]: color})}/>
    <div className="look-caption" aria-live="polite"><strong>{name}</strong>
      {value.startsWith("#") && !name.startsWith("#") && <span>{value.toUpperCase()}</span>}
    </div>
    <div className="look-tools" data-controller-row>
      <GameButton variant="custom" className="look-link" aria-pressed={detail === shot}
        onPress={() => useVehicleStudioStore.getState().focusDetail(detail === shot ? null : shot)}>
        {detail === shot ? "Whole car" : "Inspect " + title.toLowerCase()}
      </GameButton>
      <GameButton variant="custom" className="look-link" disabled={disabled}
        onPress={() => preview(camaroRoof ? {roofColor:"factory", roofStyle:"factory"} : {[selected]: "factory"})}>Reset {title.toLowerCase()}</GameButton>
    </div>
  </>;
}
