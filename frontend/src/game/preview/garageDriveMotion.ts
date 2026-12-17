import { MathUtils } from "three";
import type { DriveStage } from "./garageDriveStore";

export const DRIVE_OUT_DURATION = 6.7;
export const GARAGE_ENTRY_START_SECONDS = 1.25;
export const GARAGE_ENTRY_DURATION = 4.14;

export function sampleDriveOut(seconds: number) {
  const ease = (start: number, end: number) => MathUtils.smoothstep(seconds, start, end);
  const stage: DriveStage = seconds < GARAGE_ENTRY_START_SECONDS ? "opening" : seconds < 3.05 ? "entering"
    : seconds < GARAGE_ENTRY_DURATION ? "closing" : seconds < DRIVE_OUT_DURATION ? "driving" : "finished";
  // Establish the exterior grip before swinging the door, then release before entry.
  const closeDoor = ease(3.08, 3.86);
  return {
    stage,
    door: ease(.48, 1.16) - closeDoor,
    handlesDoor: ease(.13, .47) * (1 - ease(.78, 1.14)),
    faceDoor: ease(.02, .47),
    closeDoor,
    enter: MathUtils.clamp((seconds - GARAGE_ENTRY_START_SECONDS) / 1.8, 0, 1),
    travel: 3.9 * ease(GARAGE_ENTRY_DURATION, DRIVE_OUT_DURATION),
    brake: ease(6, 6.6),
  };
}

export type DriveOutPose = ReturnType<typeof sampleDriveOut> & { insidePull?: number; supportStep?: number };

export const BRZ_ENTRY_SECONDS = 4.85;
export const BRZ_EXIT_SECONDS = 3.75;

// The compact panel and the detailed rig share this fraction. A normal
// 60° hinge stops at 45° for boarding, leaving its manual travel intact.
const ENTRY_SWING = .75;

export function sampleBrzEntry(seconds: number, lowCoupe = true): DriveOutPose {
  const base = sampleDriveOut(seconds);
  const ease = (start: number, end: number) => MathUtils.smoothstep(seconds, start, end);
  const closeDoor = ease(3.64, 4.55);
  // Plant the hand before the panel moves. Keep it on the pull through
  // the latch, then ease back to the rim before the driver takes control.
  const insidePull = ease(3.05, 3.56) * (1 - ease(4.59, BRZ_ENTRY_SECONDS));
  if (!lowCoupe) {
    // Keep the longer-reach cars' fitted handle path through the initial
    // pull, then ease the second half of the swing into the shorter stop.
    const opening = base.door + base.closeDoor;
    const swing = opening - (1 - ENTRY_SWING) * Math.max(0, 2 * opening - 1) ** 2;
    return { ...base, door: swing - ENTRY_SWING * closeDoor, closeDoor,
      supportStep: ease(.83, 1.25),
      insidePull, travel: 0, brake: 0,
      stage: seconds >= 3.05 ? "closing" : base.stage };
  }
  // Ease the long coupe door off the latch. Give the hand time to leave
  // the panel before the leading foot lifts, keeping the world handoff fixed.
  return { ...base, door: ENTRY_SWING * (ease(.48, 1.46) - closeDoor), closeDoor,
    supportStep: ease(.96, 1.48),
    handlesDoor: ease(.02, .47) * (1 - ease(.80, 1.43)),
    enter: MathUtils.clamp((seconds - 1.48) / 1.87, 0, 1),
    insidePull, travel: 0, brake: 0,
    stage: seconds < 1.48 ? "opening" : seconds < 3.35 ? "entering" : "closing" };
}

export function sampleBrzExit(seconds: number) {
  const ease = (start: number, end: number) => MathUtils.smoothstep(seconds, start, end);
  return {
    // Release the latch and push the door before the near foot crosses the sill.
    release: ease(.39, .57) * (1 - ease(.77, 1.02)),
    door: .29 * ease(.59, .99) + .71 * ease(.96, 1.48),
    insideGrip: ease(.06, .39) * (1 - ease(.77, 1.04)),
    enter: 1 - MathUtils.clamp((seconds - 1.54) / 1.94, 0, 1),
  };
}

export type BrzExitPose = ReturnType<typeof sampleBrzExit>;
