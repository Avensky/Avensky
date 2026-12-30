import { GameButton } from "../../components/GameButton";
import { ae86Preset, ae86Presets } from "../../vehicles/ae86Installed";
import { ae86Choices, normalizeAe86Parts, type Ae86Parts, type Ae86Slot } from "../../vehicles/cosmetics/ae86Parts";

const options = [
  ["arches","Pandem arches"], ["skirts","Pandem skirts"], ["wing","Pandem wing"],
  ["hood","Mesa carbon hood"], ["fogs","Mesa fog lamps"],
] as const satisfies ReadonlyArray<readonly [Ae86Slot,string]>;

type Props = { parts?: Ae86Parts; onChange: (parts:Ae86Parts) => void; disabled?: boolean };

export function Ae86PartsControls({parts, onChange, disabled}: Props) {
  const current = normalizeAe86Parts(parts);
  return <>
    <div className="panel-color-title">AE86 parts · Builds</div>
    <div className="look-palette" role="group" aria-label="AE86 presets" data-controller-row data-controller-columns="2">
      {ae86Presets.map(([id, label]) =>
        <GameButton key={id} variant="custom" disabled={disabled} data-ae86-preset={id}
          aria-pressed={current === ae86Preset(id)} onPress={() => onChange(ae86Preset(id))}>
          {label}
        </GameButton>)}
    </div>
    <div className="panel-color-title">Mix individual parts</div>
    <div className="look-palette" role="group" aria-label="AE86 individual parts" data-controller-row data-controller-columns="2">
      {options.map(([slot, label]) =>
        <GameButton key={slot} variant="custom" disabled={disabled} data-ae86-part={slot}
          aria-pressed={!!current[slot]} onPress={() => onChange(normalizeAe86Parts({
            ...current, [slot]: current[slot] ? undefined : ae86Choices[slot][0],
          }))}>{label}</GameButton>)}
    </div>
  </>;
}
