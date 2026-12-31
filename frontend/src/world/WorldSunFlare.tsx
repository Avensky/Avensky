import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { createSunFlare } from "./sunFlare";
import { sunFlareStrength, type WorldSun } from "./sunlight";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { usePreferencesStore } from "../store/preferences/preferencesStore";

export function WorldSunFlare({ sun, submerged, transmission }: {
  sun: RefObject<WorldSun>; submerged: RefObject<boolean>; transmission: RefObject<number>;
}) {
  const holder = useRef<Group>(null);
  const flare = useRef<ReturnType<typeof createSunFlare> | null>(null);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useEffect(() => {
    const group = holder.current;
    const instance = createSunFlare();
    flare.current = instance;
    group?.add(instance.object);
    return () => {
      group?.remove(instance.object);
      instance.dispose();
      flare.current = null;
    };
  }, []);
  useFrame(() => {
    const settings = useRenderSettingsStore.getState();
    flare.current?.update(sun.current, sunFlareStrength(sun.current, {
      quality: settings.cityQuality, lowDetail: settings.lowDetail,
      reducedMotion: !!reduced?.matches || usePreferencesStore.getState().reducedMotion,
      submerged: submerged.current,
    }), transmission.current);
  });
  return <group ref={holder} name="world-sun-effects" dispose={null} />;
}
