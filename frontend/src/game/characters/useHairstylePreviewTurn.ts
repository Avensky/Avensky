import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useCharacterPreviewStore } from "./characterPreviewStore";
import type { WardrobePreview } from "./wardrobePreviewAssets";

// Pitch, yaw and roll in radians. Keep each response within a small preview pose.
export const HAIRSTYLE_GESTURES = [
  { angles: [-.045, .25, -.055], anticipation: .14, settle: .34 }, // Look to one side.
  { angles: [.14, -.03, .015], anticipation: .16, settle: .27 }, // Nod.
  { angles: [-.03, -.23, .065], anticipation: .18, settle: .34 }, // Look to the other side.
  { angles: [-.065, .06, -.13], anticipation: .19, settle: .32 }, // Tilt the head.
] as const;
export type HairstyleTurn = { progress: number; gesture: number; settling: boolean };
const stockCut = (preview: WardrobePreview) => preview.look.appearance.hair === "cropped" ? "cropped" : "natural";

export function useHairstylePreviewTurn(preview: WardrobePreview, requestedHair: string, enabled: boolean, creator: boolean, paused: boolean) {
  const [shown, setShown] = useState(preview);
  const turn = useRef<HairstyleTurn>({ progress: 0, gesture: HAIRSTYLE_GESTURES.length - 1, settling: false });
  const invalidate = useThree(state => state.invalidate);
  const reducedMotion = usePreferencesStore(state => enabled && state.reducedMotion);
  const systemMotion = useMemo(() => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"), []);

  const sameActor = shown.scene === preview.scene && shown.look.character.id === preview.look.character.id;
  const cutChanged = preview.hairSource !== shown.hairSource
    || (!preview.hairSource && stockCut(preview) !== stockCut(shown));
  const changingCut = enabled && sameActor && cutChanged;
  const latest = requestedHair === preview.look.appearance.hair;
  const blockedByView = useCharacterPreviewStore(view => enabled && (
    view.insideCar || Boolean(view.emote) || (!creator && (view.camera !== "Hair" || view.playbackPaused))
  ));
  const motionEnabled = enabled && !paused && !reducedMotion && !blockedByView;
  // A newer request may still be loading. Keep the current cut until it arrives.
  if (shown !== preview && (!changingCut || (latest && (!motionEnabled || systemMotion?.matches)))) setShown(preview);

  useLayoutEffect(() => () => {
    turn.current.progress = 0;
    turn.current.settling = false;
  }, [shown.scene, shown.look.character.id]);
  useLayoutEffect(() => {
    const wasTurning = turn.current.progress > 0;
    if (!motionEnabled || systemMotion?.matches) {
      turn.current.progress = 0;
      turn.current.settling = false;
    }
    if (changingCut || wasTurning) invalidate();
  }, [changingCut, latest, motionEnabled, systemMotion, invalidate]);

  useFrame((_, delta) => {
    const pending = changingCut && latest;
    const motion = turn.current;
    if (!pending && !motion.progress) return;
    if (!motionEnabled || systemMotion?.matches) {
      motion.progress = 0;
      motion.settling = false;
      if (pending) setShown(preview);
      invalidate();
      return;
    }
    // Demand-mode rendering can resume after a long idle. Give the turn a
    // visible lead-in even when the first frame reports a large delta.
    const step = Math.min(delta, 1 / 30);
    if (pending && !motion.settling) {
      if (!motion.progress) motion.gesture = (motion.gesture + 1) % HAIRSTYLE_GESTURES.length;
      motion.progress = Math.min(1, motion.progress + step / HAIRSTYLE_GESTURES[motion.gesture].anticipation);
      if (motion.progress === 1) {
        motion.settling = true;
        setShown(preview);
      }
    } else {
      motion.progress = Math.max(0, motion.progress - step / HAIRSTYLE_GESTURES[motion.gesture].settle);
      if (!motion.progress) motion.settling = false;
    }
    invalidate();
  }, -1.5);

  return { shown, turn };
}
