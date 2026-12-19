import { useLayoutEffect } from "react";
import { createPortal, useThree } from "@react-three/fiber";
import type { Group } from "three";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { GarageFloorReflection } from "./GarageFloorReflection";
import { GarageGlow } from "./GarageGlow";
import { GarageTurbineDeck } from "./GarageTurbineDeck";
import { DEFAULT_PREVIEW_PLATFORM } from "./previewPlacement";

// Actors and the optional turntable share the authored garage scene and its active camera.
export function VehiclePlatform({ turntable, floorCaptureRate }: {
  turntable: Group;
  floorCaptureRate?: number;
}) {
  const scene = useThree(state => state.scene);
  const floorReflection = usePreferencesStore(state => state.garageEffects.floorReflections && state.garageEffects.reflectionStrength > 0);
  const radius = DEFAULT_PREVIEW_PLATFORM[0] / 2;
  return <>
    {createPortal(<GarageTurbineDeck radius={radius} />, turntable)}
    {floorReflection && createPortal(<GarageFloorReflection radius={radius} captureRate={floorCaptureRate} />, scene)}
  </>;
}

export function GarageEnvironment({ onSettled, showroomEffects }: { onSettled: () => void; showroomEffects: boolean }) {
  useLayoutEffect(onSettled, [onSettled]);
  return showroomEffects ? <GarageGlow /> : null;
}
