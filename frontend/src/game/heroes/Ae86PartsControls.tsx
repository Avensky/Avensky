import { GameButton } from "../../components/GameButton";
import { ae86Preset, ae86Presets } from "../../vehicles/ae86Installed";
import { ae86Choices, normalizeAe86Parts, type Ae86Parts, type Ae86Slot } from "../../vehicles/cosmetics/ae86Parts";

const options = [
  ["arches","Pandem arches"], ["skirts","Pandem skirts"], ["wing","Pandem wing"],
  ["hood","Mesa carbon hood"], ["fogs","Mesa fog lamps"],
] as const satisfies ReadonlyArray<readonly [Ae86Slot,string]>;

type Props = { parts?: Ae86Parts; onChange: (parts:Ae86Parts) => void; disabled?: boolean };

// Small, paint-independent profiles keep the kit differences legible without loading another car.
function KitProfile({parts}: {parts:Ae86Parts}) {
  return <svg viewBox="0 0 220 80" width="150" height="54" aria-hidden="true">
    <ellipse cx="110" cy="68" rx="102" ry="6" fill="#000" opacity=".6"/>
    <path fill="#d2d9df" d="M9 56l3-20 50-24 55 1 39 22 48 6 7 9-2 12H10Z"/>
    <path fill="#344355" stroke="#0b1320" strokeWidth="3" d="M29 35l36-19 50 1 33 18Z"/>
    <path stroke="#111827" strokeWidth="4" d="M78 17l-2 19m53-12 12 11"/>
    <path stroke="#fff" opacity=".38" d="M95 20L84 33m19-13-10 13m16-13-10 13"/>
    <path fill="#20232a" d="M9 51l202-1v12H9ZM9 35h18v8H9Zm189 7h10v6h-10Z"/>
    <path stroke="#e54b37" strokeWidth="5" d="M11 39h15"/>
    <path d="M79 38v21h63l-1-22" fill="none" stroke="#697480"/>
    <path d="M84 41h8" stroke="#0b1018" strokeWidth="2"/>
    {parts.hood && <path d="M144 34l60 6 5 4-65-4Z" fill="#090f16" stroke="#667889"/>}
    {parts.wing && <path d="M9 34L6 20h17l-1 4H12l4 9Z" fill="#efbb72" stroke="#171820"/>}
    {parts.skirts && <path d="M62 58h91l5 7H56Z" fill="#efbb72"/>}
    {parts.fogs && <path d="M200 54h10v5h-10z" fill="#ffcf5e" stroke="#ffefac"/>}
    {[46,173].map(x=><g key={x} transform={"translate("+x+" 56)"}>
      {parts.arches && <path d="M-20 6Q-18-27 0-23Q18-25 20 6" fill="#141922" stroke="#efbb72" strokeWidth="4"/>}
      <circle r="16" fill="#0b0e13"/>
      <circle r="10" stroke="#ddd" strokeWidth="2" fill="#373e47"/>
      <path d="M0-10V10M-10 0H10M-7-7L7 7M-7 7L7-7" stroke="#aeb8c0" strokeWidth="2"/>
      <circle r="3" fill="#ddd"/>
    </g>)}
  </svg>;
}

export function Ae86PartsControls({parts, onChange, disabled}: Props) {
  const current = normalizeAe86Parts(parts);
  return <>
    <div className="panel-color-title">AE86 parts · Builds</div>
    <div className="look-palette" role="group" aria-label="AE86 presets" data-controller-row data-controller-columns="2">
      {ae86Presets.map(([id, label]) =>
        <GameButton key={id} variant="custom" disabled={disabled} data-ae86-preset={id}
          aria-pressed={current === ae86Preset(id)} onPress={() => onChange(ae86Preset(id))}>
          <KitProfile parts={ae86Preset(id)}/>{label}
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
