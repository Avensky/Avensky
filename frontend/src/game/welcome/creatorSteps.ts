const CREATOR_STEPS = ["gender", "looks", "skin", "hair", "eyes", "makeup", "voice", "personality"] as const;
export type CreatorStep = typeof CREATOR_STEPS[number];
export function creatorSteps(): readonly CreatorStep[] {
  return CREATOR_STEPS;
}

export const hairFields = ["hairstyle", "hair_color"] as const;
export const eyeFields = ["eye_shape", "eye_type", "eye_color", "brow_style", "brow_color", "eye_effect"] as const;
export type AppearanceField = typeof hairFields[number] | typeof eyeFields[number];
export const fieldLabels: Record<AppearanceField, string> = {
  hairstyle: "Hairstyle", hair_color: "Hair color", eye_shape: "Eye shape", eye_type: "Iris type",
  eye_color: "Iris color", brow_style: "Eyebrows", brow_color: "Eyebrow color", eye_effect: "Eye effects",
};
