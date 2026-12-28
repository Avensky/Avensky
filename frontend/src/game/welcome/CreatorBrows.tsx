import { GameButton } from "../../components/GameButton";
import { DEFAULT_BROW_ADJUSTMENTS, type BrowAdjustments } from "../characters/browShape";
import { CHARACTER_APPEARANCE_OPTIONS, type CharacterAppearance } from "../characters/characterCatalog";
import { CreatorOption } from "./CreatorOption";
import "./creatorBrows.css";

// A silhouette for each preset. The actor in the garage shows the finished
// shape with its pigment, adjustments, skin and animation.
const silhouettes: Record<string, string> = {
  original: "M9 26 Q8 20 13 19 C41 16 56 6 78 12 Q91 16 101 24 Q81 15 69 16 C49 17 22 29 9 26Z",
  arched: "M9 26 Q8 20 13 19 C35 17 56 3 72 6 Q88 10 101 24 Q81 11 69 12 C52 12 23 30 9 26Z",
  straight: "M9 23 Q8 16 13 16 C35 15 65 12 81 15 Q94 17 101 22 C78 16 35 25 9 23Z",
  rounded: "M9 25 Q7 20 12 17 C34 2 77 1 101 25 C74 9 43 9 15 25 Q11 27 9 25Z",
  angled: "M9 26 L10 18 Q35 15 73 5 L101 25 L72 12 Q32 26 9 26Z",
  lifted: "M9 29 Q7 22 12 21 C29 20 58 9 78 8 Q93 7 102 11 C76 9 44 28 9 29Z",
  tapered: "M9 27 Q5 17 14 16 C34 16 54 8 69 12 Q87 15 101 24 C61 8 45 26 9 27Z",
  bold: "M9 27 Q5 15 13 14 C35 13 56 4 76 8 Q91 11 101 25 Q77 15 62 18 C42 22 20 30 9 27Z",
  slim: "M9 24 Q8 21 13 20 C42 16 55 8 72 12 Q90 16 101 24 C65 6 58 19 9 24Z",
};

export function BrowPreview({ styleId = "original" }: { styleId?: string }) {
  return <svg className="creator-brow-preview" data-body-preview="browStyle" viewBox="0 0 110 36" aria-hidden="true">
    <path fill="currentColor" d={silhouettes[styleId] ?? silhouettes.original} />
  </svg>;
}

const controls = [
  ["thickness", "Thickness"], ["height", "Height"], ["spacing", "Spacing"], ["curvature", "Curvature"],
] as const satisfies ReadonlyArray<readonly [keyof BrowAdjustments, string]>;

export function CreatorBrows({ appearance, busy, onChange, onContinue }: {
  appearance: CharacterAppearance; busy: boolean; onContinue?: () => void;
  onChange: (change: Partial<CharacterAppearance>) => void;
}) {
  const active = appearance.brow_style ?? "original";
  const adjustments = appearance.brow_adjustments ?? DEFAULT_BROW_ADJUSTMENTS;
  function adjust(next: BrowAdjustments) {
    // Use the same representation as an untouched save when all four are neutral.
    onChange({ brow_adjustments: controls.some(([key]) => next[key] !== 0) ? next : undefined });
  }
  return <div className="creator-brows" data-color-field="brow_style">
    <div className="creator-brow-grid" data-controller-row data-controller-columns="auto" role="group" aria-label="Eyebrow styles">
      {CHARACTER_APPEARANCE_OPTIONS.brow_style.map(({ id, label }) => {
        const selected = active === id;
        // Moving through the preset grid to reach the adjustments must never
        // replace the current style. Only activation changes a brow.
        return <CreatorOption key={id} id={id} label={label} busy={busy} selected={selected} hideTooltip
          onPick={() => { if (!selected) onChange({ brow_style: id }); }} onConfirm={selected ? onContinue : undefined}>
          <BrowPreview styleId={id} />
          <span>{label}</span>
        </CreatorOption>;
      })}
    </div>
    {controls.map(([key, label]) => {
      const steps = Math.round(adjustments[key] * 10);
      function button(direction: -1 | 1) {
        const name = direction === 1 ? "Increase" : "Decrease";
        return <GameButton variant="custom" className="creator-mix-button chamfered-frame"
          data-creator-option={key + (direction === 1 ? "-up" : "-down")} aria-label={name + " eyebrow " + key}
          disabled={busy || steps === direction * 10}
          onPress={() => adjust({ ...adjustments, [key]: (steps + direction) / 10 })}>
          {direction === 1 ? "+" : "−"}
        </GameButton>;
      }
      return <div key={key} className="creator-brow-control" data-controller-row role="group" aria-label={label}>
        <span>{label}</span>
        {button(-1)}
        <output aria-label={label}>{steps > 0 ? "+" : ""}{steps}</output>
        {button(1)}
      </div>;
    })}
    <GameButton variant="menu" className="creator-brow-reset" data-creator-option="reset-adjustments" data-controller-row
      disabled={busy || !controls.some(([key]) => adjustments[key] !== 0)}
      onPress={() => adjust(DEFAULT_BROW_ADJUSTMENTS)}>Reset adjustments</GameButton>
  </div>;
}
