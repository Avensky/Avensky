const CREATOR_STEPS = ["gender", "looks", "skin", "hair", "eyes", "makeup", "voice", "personality"] as const;
export type CreatorStep = typeof CREATOR_STEPS[number];
export function creatorSteps(): readonly CreatorStep[] {
  return CREATOR_STEPS;
}
