import { softwareGarage } from "./garageBudget";
import { useLayoutEffect } from "react";
import { createPortal, useThree } from "@react-three/fiber";
import type { Group, Vector3 } from "three";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { GarageFloorReflection } from "./GarageFloorReflection";
import { GarageGlow } from "./GarageGlow";
import { GarageTurbineDeck } from "./GarageTurbineDeck";
import { GARAGE_PARKING } from "./garageServiceLayout";
import { DEFAULT_PREVIEW_PLATFORM } from "./previewPlacement";

// Actors and the optional turntable share the authored garage scene and its active camera.
export function VehiclePlatform({ turntable, floorCaptureRate, center }: {
  floorCaptureRate?: number;
} & ({ center: Vector3; turntable?: never } | { center?: never; turntable: Group })) {
  const scene = useThree(state => state.scene);
  const limited = useThree(s=>softwareGarage(s.gl));
  const floorReflection = usePreferencesStore(state => state.garageEffects.floorReflections && state.garageEffects.reflectionStrength > 0);
  const radius = center ? GARAGE_PARKING.radius : DEFAULT_PREVIEW_PLATFORM[0] / 2;
  return <>
    {turntable && createPortal(<GarageTurbineDeck radius={radius} />, turntable)}
    {!limited && floorReflection && createPortal(<group position={center}><GarageFloorReflection radius={radius} captureRate={floorCaptureRate} /></group>, scene)}
  </>;
}

export function GarageEnvironment({ onSettled, showroomEffects }: { onSettled: () => void; showroomEffects: boolean }) {
  useLayoutEffect(onSettled, [onSettled]);
  return showroomEffects ? <GarageGlow /> : null;
}
