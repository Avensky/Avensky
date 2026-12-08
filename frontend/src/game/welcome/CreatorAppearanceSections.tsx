import { GameButton } from "../../components/GameButton";
import { BodyFeaturePreview } from "../characters/BodyFeaturePreview";
import { CHARACTER_APPEARANCE_OPTIONS, characterAppearance, type CharacterAppearance, type CharacterChoice } from "../characters/characterCatalog";
import { EYE_EFFECTS } from "../characters/eyeAppearance";
import { CreatorOption } from "./CreatorOption";

export const hairFields = ["hairstyle", "hair_color"] as const;
export const eyeFields = ["eye_shape", "eye_type", "eye_color", "brow_style", "brow_color", "eye_effect"] as const;
export type AppearanceField = typeof hairFields[number] | typeof eyeFields[number];
export const fieldLabels: Record<AppearanceField, string> = {
  hairstyle: "Hairstyle", hair_color: "Hair color", eye_shape: "Eye shape", eye_type: "Iris type",
  eye_color: "Iris color", brow_style: "Eyebrows", brow_color: "Eyebrow color", eye_effect: "Eye effects",
};
const feature = {
  hairstyle: "hairstyle", hair_color: "hair", eye_shape: "eyes", eye_type: "eyes",
  eye_color: "eyes", brow_style: "brows", brow_color: "brows", eye_effect: "eyes",
} as const;

export function CreatorAppearanceSections({ fields, title, choice, busy, onOpen }: {
  fields: readonly AppearanceField[]; title: string; choice: CharacterChoice; busy: boolean;
  onOpen: (field: AppearanceField) => void;
}) {
  return <div className="creator-options creator-color-options creator-appearance-sections" data-controller-row
    data-controller-columns="auto" role="group" aria-label={title + " settings"}>
    {fields.map(field => <GameButton key={field} variant="custom" className="creator-option creator-appearance-card chamfered-frame"
      aria-label={fieldLabels[field]} data-creator-option={field} data-appearance-section={field} disabled={busy} onPress={() => onOpen(field)}>
      <span className="creator-appearance-picture"><BodyFeaturePreview feature={feature[field]} characterId={choice.id}/></span>
      <span className="creator-appearance-label">{fieldLabels[field]}</span>
    </GameButton>)}
  </div>;
}

export function CreatorEyeDetails({ field, choice, onChoice, busy, onContinue }: {
  field: "eye_shape" | "brow_style" | "eye_effect"; choice: CharacterChoice;
  onChoice: (choice: CharacterChoice, patch: Partial<CharacterAppearance>) => void; busy: boolean; onContinue: () => void;
}) {
  const appearance = characterAppearance(choice);
  const options = field === "eye_effect" ? EYE_EFFECTS : CHARACTER_APPEARANCE_OPTIONS[field];
  const active = appearance[field] ?? (field === "eye_effect" ? "none" : "original");
  return <div className="creator-preview-field" data-color-field={field}>
    <div role="group" aria-label={fieldLabels[field] + " options"} data-controller-row data-controller-columns="auto"
      className="creator-options creator-color-options creator-eye-detail-options">
      {options.map(option => {
        function pick() {
          if (busy || active === option.id) return;
          const patch = { [field]: option.id };
          onChoice({ ...choice, appearance: { ...(choice.appearance ?? appearance), ...patch } }, patch);
        }
        return <CreatorOption key={option.id} id={option.id} label={option.label} busy={busy} hideTooltip
          selected={active === option.id} onFocusOption={pick} onPick={pick} onConfirm={onContinue}>
          <span className="creator-appearance-label">{option.label}</span>
        </CreatorOption>;
      })}
    </div>
  </div>;
}
