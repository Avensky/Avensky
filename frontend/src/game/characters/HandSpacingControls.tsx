import { useId } from "react";
import type { AnimationFit } from "./characterPersonality";

const choices: readonly { value: AnimationFit; label: string; description: string }[] = [
  { value: "auto", label: "Auto", description: "Match the current outfit." },
  { value: "fitted", label: "Close", description: "Relaxed arms, closer to the body." },
  { value: "full", label: "Wide", description: "More room around wide skirts." },
];

/** Wardrobe Settings edits the outfit-fit preference shared by both motion libraries. */
export function HandSpacingControls({ value, disabled, disabledReason, onChange }: {
  value: AnimationFit;
  disabled: boolean;
  disabledReason?: string;
  onChange: (value: AnimationFit) => void;
}) {
  const hintId = useId();
  return <div className="fitting-hands" role="group" aria-label="Hand spacing" aria-describedby={hintId}>
    <span className="fitting-hands-label">Hands</span>
    <div className="fitting-hands-options" data-controller-row data-controller-columns="3">
      {choices.map(choice => <button key={choice.value} type="button" className="menu-control"
        data-hand-fit={choice.value} aria-label={`${choice.label} hand spacing`} aria-pressed={value === choice.value}
        title={choice.description} disabled={disabled}
        onClick={() => { if (choice.value !== value) onChange(choice.value); }}>{choice.label}</button>)}
    </div>
    <p id={hintId} className="fitting-hands-hint">{disabledReason ?? choices.find(choice => choice.value === value)?.description}</p>
  </div>;
}
