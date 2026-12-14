import { defaultEmoteFrame, type CreatedEmote } from "./emoteAuthoring";

/** Owned by the open Wardrobe so switching fit-check tabs keeps unfinished work. */
export function createEmoteDraft(): CreatedEmote {
  return {
    id: crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(18)), byte => byte.toString(16).padStart(2, "0")).join(""),
    name: "", frames: [defaultEmoteFrame(), defaultEmoteFrame("pose-greeting")],
  };
}

export type PosePackState = { from: string; motion: string; to: string; search: string; sequenceOpen: boolean };
export function createPosePackState(): PosePackState {
  return { from: "pose-neutral", motion: "010", to: "pose-weight-shift", search: "", sequenceOpen: false };
}
