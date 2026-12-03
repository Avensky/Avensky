import { rookDorianEnabled } from "../characters/rookDorian";

const CREATOR_STEPS = ["gender", "looks", "skin", "hairstyle", "hair", "eyes", "makeup", "personality"] as const;
export type CreatorStep = typeof CREATOR_STEPS[number];
export function creatorSteps(characterId: string): readonly CreatorStep[] {
  return rookDorianEnabled(characterId) ? CREATOR_STEPS.filter(step => step !== "makeup") : CREATOR_STEPS;
}
