export const coastTrials = ["stage-coast-86-v1", "stage-coast-86-v2"] as const;
export function isCoastTrial(id: string) {
  return coastTrials.some(candidate => candidate === id);
}
