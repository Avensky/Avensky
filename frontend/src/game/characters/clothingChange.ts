import type { CharacterLook } from "./characterCatalog";
import type { Emote } from "./garageEmotes";

// Internal fitting actions use the same arm IK, finger articulation and fitted
// clearance as standing emotes. They aren't selectable or network emote IDs.
const grip = {
  fingers: ["pinch", "pinch"],
  leftPalm: [[-.18,.87,.2],[0,0,-1]],
  rightPalm: [[.18,.87,.2],[0,0,-1]],
} as const;
const waistGrip = {
  fingers: ["pinch", "pinch"],
  leftPalm: [[-.85,.25,.15],[0,0,-1]],
  rightPalm: [[.85,.25,.15],[0,0,-1]],
} as const;
export const pullOn: Emote = {
  id: "fitting-pull-on", name: "Settle shoulders and hem", duration: 1.62, keys: [
    [.13, { leftHand: [1.14,-.54,.62], rightHand: [-1.18,-.49,.58], head: [.11,.05,0] }],
    [.27, { ...grip, leftHand: [.83,-.22,.48], rightHand: [-.77,-.12,.45],
      head: [.17,.1,-.05], torso: [.05,-.05,.02], sway: -.012 }],
    [.36, { ...grip, leftHand: [.71,-.12,.43], rightHand: [-.72,-.13,.44],
      head: [.18,.04,-.025], torso: [.065,-.01,.015], rise: -.015 }],
    [.47, { ...grip, leftHand: [.77,-.16,.44], rightHand: [-.91,-.31,.44],
      head: [.11,-.07,.04], torso: [-.02,.05,-.04], sway: .018 }],
    [.63, { ...grip, leftHand: [.81,-.55,.49], rightHand: [-.76,-.62,.46],
      head: [.21,-.04,.01], torso: [.038,.021,0], rise: -.01 }],
    [.76, { leftHand: [.93,-.78,.46], rightHand: [-.95,-.74,.43], fingers:["cup","cup"],
      head: [.15,.065,0], torso: [.02,-.04,0] }],
    [.89, { head: [.025,.035,-.014], torso: [-.024,0,0], face: [.37,.18] }],
  ],
};
export const waistFit: Emote = {
  id: "fitting-waist", name: "Adjust waistband", duration: 1.46, keys: [
    [.14, { head: [.16,.05,0], torso: [.045,.03,0] }],
    [.29, { leftHand: [1.02,-.82,.48], rightHand: [-.94,-.78,.49], head: [.22,.08,0], rise: -.018 }],
    [.39, { ...waistGrip, leftHand: [.87,-.72,.4], rightHand: [-.86,-.7,.42],
      torso: [.087,.034,.015], head: [.24,.025,0], rise: -.033 }],
    [.55, { ...waistGrip, leftHand: [.9,-.59,.43], rightHand: [-.92,-.6,.41],
      torso: [-.017,-.03,0], head: [.18,-.055,0], sway: .013 }],
    [.73, { leftHand: [1.02,-.81,.34], rightHand: [-1,-.8,.32], fingers: ["cup","cup"],
      head: [.15,.04,.03], torso: [.024,.045,0], sway: -.011 }],
    [.88, { head: [.035,.027,0], face: [.32,.21] }],
  ],
};

export type DressingTake = { id: string; swap: number; duration: number; progress: number };
export type DressingClock = { current: DressingTake | null };

function changed(a: object | undefined, b: object | undefined, keys: string[]) {
  return keys.some(k => (a as Record<string, unknown> | undefined)?.[k] !== (b as Record<string, unknown> | undefined)?.[k]);
}
export function clothingChange(a: CharacterLook, b: CharacterLook): DressingTake | null {
  if (a.character.id !== b.character.id || a.bag || b.bag || (a.appearance.hair ?? "natural") !== (b.appearance.hair ?? "natural")) return null;
  const different = (...keys: string[]) => changed(a.garments, b.garments, keys)
    || changed(a.rookWardrobe?.slots, b.rookWardrobe?.slots, keys)
    || keys.some(k => a.removedClothing.some(id => id === k) !== b.removedClothing.some(id => id === k));
  if (a.outfit.id !== b.outfit.id || changed(a.wardrobe, b.wardrobe, ["set","shirt"])
    || changed(a.corset, b.corset, ["set"]) || different("outer","top","dress","coat","corset","mantle","bra","harness")) {
    return { id: pullOn.id, swap: .36, duration: pullOn.duration, progress: 0 };
  }
  if (different("pants","waist","skirt","outer-skirt","belt","underskirt","briefs","village-skirt")
      || changed(a.wardrobe, b.wardrobe, ["waist","cut"])) {
    return { id: waistFit.id, swap: .39, duration: waistFit.duration, progress: 0 };
  }
  if (different("sleeves","leftArm","rightArm","bracer")) return { id: "109", swap: .36, duration: 1.8, progress: 0 };
  if (different("hat","bonnet-bow")) return { id: "188", swap: .32, duration: 1.85, progress: 0 };
  if (different("shoes","socks")) return { id: "110", swap: .17, duration: 1.85, progress: 0 };
  return null;
}

// Hold the exact contact pose for the render that installs the new look.
export function stepDressing(take: DressingTake, delta: number) {
  const next = take.progress + Math.min(Math.max(0, delta), 1 / 30) / take.duration;
  if (take.progress < take.swap && next >= take.swap) {
    take.progress = take.swap;
    return "swap";
  }
  take.progress = Math.min(1, next);
  return take.progress === 1 ? "done" : "play";
}
