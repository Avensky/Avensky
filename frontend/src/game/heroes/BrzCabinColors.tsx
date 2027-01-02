import { useLayoutEffect, useRef } from "react";
import { GameButton } from "../../components/GameButton";
import { BRZ_CABIN_PARTS } from "../preview/brzCabin";
import { BrzCabinProfile } from "./BrzCabinProfile";
import { KitCard } from "./KitCard";
import { useBrzCabinStudio } from "./vehicleStudioStore";
import "./brzCabinColors.css";

export type CabinPart = typeof BRZ_CABIN_PARTS[number];
export type CabinControls = {
  selected: CabinPart | null;
  select: (part: CabinPart) => void;
  cockpit: boolean;
  toggleView: () => void;
  canSave: boolean;
};
const cabinLabels: Record<CabinPart["id"],string> = {
  "seat-fabric":"Fabric", "seat-shell":"Shells", "seat-rail":"Rails", "seat-brace":"Braces",
  "seat-belt":"Straps", "seat-buckle":"Buckles", "harness-mount":"Mounts",
  "steering-wheel":"Rim", "steering-trim":"Trim", "parking-brake":"Brake", "shift-knob":"Shifter",
};

const shades = { Onyx:"#191c21", Stone:"#958e85", Ivory:"#eddabe", Cognac:"#b96632", Crimson:"#be1732", Navy:"#193d74" };

export function BrzCabinColorControls({selected, select, cockpit, toggleView, canSave}: CabinControls) {
  const {colors, savedColors, previewColor, applyColors, discardColors, sessionOnly} = useBrzCabinStudio();
  // The part grid and the palette share one preview. Leaving Interior cancels it.
  useLayoutEffect(() => discardColors, [discardColors]);
  const panel = useRef<HTMLDivElement>(null);
  const dirty = colors !== savedColors;
  const finish = (commit: () => void) => {
    // The newly disabled action leaves the D-pad row. Return to the edit.
    const target = panel.current?.querySelector<HTMLElement>(selected
      ? '[data-cabin-shade][aria-pressed=true], [data-cabin-factory][aria-pressed=true]'
      : '[data-cabin-part][data-preview]');
    commit();
    (target ?? panel.current?.querySelector("input"))?.focus({preventScroll:true});
  };
  const view = cockpit ? "Showroom" : "Cockpit";
  const color = selected && colors[selected.id];
  return <div ref={panel} data-controller-rows className="brz-cabin">
    {!selected ? <div className="kit-grid cabin-parts" role="group" aria-label="Cabin parts"
      data-controller-row data-controller-columns="4">
      {BRZ_CABIN_PARTS.map(part => {
        const {id, label} = part;
        const changed = colors[id] !== savedColors[id];
        const state = changed ? "Preview" : colors[id] ? "Custom" : "Factory";
        return <KitCard key={id} data-cabin-part={id} data-preview={changed || undefined}
          label={cabinLabels[id]} aria-label={label+", "+state} title={label}
          picture={<BrzCabinProfile part={id} color={colors[id]}/>}
          onPress={() => select(part)}/>;
      })}
      <KitCard label={cockpit ? "Outside" : "Inside"} aria-label={view+" view"} data-cabin-view onPress={toggleView}
        picture={<svg viewBox="0 0 100 64" aria-hidden="true" stroke="currentColor" strokeWidth="4" fill="none">
          <path d="M13 48V14h17m40 0h17v34H70m-40 0H13"/>
          <circle cx="50" cy="31" r="20"/><path d="M30 28l20 6 20-6M50 34v16"/>
        </svg>}/>
    </div> : <>
      <div className="paint-grid cabin-shades" role="group" aria-label={selected.label+" colors"}
        data-controller-row data-controller-columns="4">
        {Object.entries(shades).map(([title, value]) =>
          <GameButton key={title} className="paint-chip" variant="custom" data-cabin-shade={title}
            aria-label={title} title={title} aria-pressed={color===value} style={{backgroundColor:value}}
            onPress={() => previewColor(selected.id, value)}>
            <span aria-hidden="true">{color===value ? "✓ " : ""}{title}</span>
          </GameButton>)}
        <label className="paint-chip paint-custom">
          <input type="color" aria-label={selected.label+" color"} value={color ?? "#35373c"}
            onChange={event => previewColor(selected.id, event.target.value)}/>
          <span>Custom</span>
        </label>
        <GameButton variant="custom" className="paint-chip" data-cabin-factory aria-label="Restore factory color"
          aria-pressed={!color} onPress={() => previewColor(selected.id)}>
          <span>{color ? "" : "✓ "}Factory</span>
        </GameButton>
      </div>
      <div className="cabin-info" data-controller-row>
        <GameButton variant="custom" data-cabin-view onPress={toggleView}>{view} view</GameButton>
        <GameButton variant="custom" data-cabin-clear aria-label={"Clear preview for "+selected.label}
          disabled={color===savedColors[selected.id]} onPress={() => finish(() => previewColor(selected.id, savedColors[selected.id]))}>
          Clear preview
        </GameButton>
        <small role="status">{sessionOnly ? "Session only" : "This device"} · {color ?? "Factory"}</small>
      </div>
    </>}
    <div className="look-actions look-commit" data-controller-row data-controller-columns="auto">
      <GameButton variant="custom" data-cabin-discard aria-label="Discard all cabin previews" disabled={!dirty} onPress={() => finish(discardColors)}>Discard</GameButton>
      <GameButton variant="custom" data-cabin-apply disabled={!dirty || !canSave} onPress={() => finish(applyColors)}>Apply</GameButton>
    </div>
  </div>;
}
