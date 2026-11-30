import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useCharacterPreviewStore } from "./characterPreviewStore";
import type { WardrobePreview } from "./wardrobePreviewAssets";

const TURN_OUT_SECONDS = .14;
const SETTLE_SECONDS = .36;
const stockCut = (preview: WardrobePreview) => preview.look.appearance.hair === "cropped" ? "cropped" : "natural";

export function useHairstylePreviewTurn(preview: WardrobePreview, requestedHair: string, enabled: boolean, creator: boolean, paused: boolean) {
  const [shown, setShown] = useState(preview);
  const progress = useRef(0);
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

  useLayoutEffect(() => () => { progress.current = 0; }, [shown.scene, shown.look.character.id]);
  useLayoutEffect(() => {
    const wasTurning = progress.current > 0;
    if (!motionEnabled || systemMotion?.matches) progress.current = 0;
    if (changingCut || wasTurning) invalidate();
  }, [changingCut, latest, motionEnabled, systemMotion, invalidate]);

  useFrame((_, delta) => {
    const pending = changingCut && latest;
    if (!pending && !progress.current) return;
    if (!motionEnabled || systemMotion?.matches) {
      progress.current = 0;
      if (pending) setShown(preview);
      invalidate();
      return;
    }
    // Demand-mode rendering can resume after a long idle. Give the turn a
    // visible lead-in even when the first frame reports a large delta.
    const step = Math.min(delta, 1 / 30);
    if (pending) {
      progress.current = Math.min(1, progress.current + step / TURN_OUT_SECONDS);
      if (progress.current === 1) setShown(preview);
    } else {
      progress.current = Math.max(0, progress.current - step / SETTLE_SECONDS);
    }
    invalidate();
  }, -1.5);

  return { shown, progress };
}
