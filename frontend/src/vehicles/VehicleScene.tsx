import {TireEffects} from './effects/TireEffects';
import { useConnectionView, useDiagnosticsView, useMotionView } from "../store/session/networkViews";
import {CtfFlagMarkers} from "../game/stats/CtfFlagMarkers";
import { VehicleHealthMarkers } from "../combat/VehicleHealthMarkers";
import { NetworkWeapons } from "../combat/NetworkWeapons";
import { NetworkHealthPacks } from "../combat/NetworkHealthPacks";
import { NetworkGuardShields } from "../combat/NetworkGuardShields";
// src/vehicles/VehicleScene.tsx
import * as THREE from "three";
import { DebugWheelVisualizer } from "../components/debugger/DebugWheelVisualizer";
import { DebugChassisPose } from "../components/debugger/DebugChassisPose";
import { DebugAntiRollBarVisualizer } from "../components/debugger/DebugAntiRollBarVisualizer";
import { DebugSlipAngleVisualizer } from "../components/debugger/DebugSlipAngleVisualizer";
import { DebugSpringVisualizer } from "../components/debugger/DebugSpringVisualizer";
import { DebugFlags, hasDebugFlag } from "../store/world/debugMasks";
import {useWorldStore} from "../store";
import { useDebugViewStore } from "../store/presentation/debugViewStore";
import { CurbsidePassengers } from "./drivers/CurbsidePassengers";
import { VehicleRoster } from "./VehicleRoster";
import {VehicleAudioScene} from '../audio/VehicleAudioScene';

export function VehicleScene() {
  const mask = useWorldStore((s) => s.debugMask);
  return (
    <>
      <VehicleRoster />
      <CurbsidePassengers />
      <TireEffects />
      <VehicleAudioScene />
      <NetworkWeapons />
      <NetworkHealthPacks />
      <NetworkGuardShields />
      <VehicleHealthMarkers />
      <CtfFlagMarkers />
      {mask !== 0 && <VehicleDiagnostics />}
    </>
  );
}

function VehicleDiagnostics() {
  // Membership/diagnostics may rerender; poses belong to frame callbacks.
  const hasSnapshot = useMotionView((s) => s.snapshot !== null);
  const playerId = useConnectionView(s => s.playerId);
  // Force/ray diagnostics stay raw. Chassis and wheel poses now share
  // the GLB/camera timeline; OFF exposes raw poses for contact inspection.
  const debug = useDiagnosticsView((s) => s.debugOverlay);

  const playerScope = useDebugViewStore((s) => s.playerScope);

  const debugMask = useWorldStore((s) => s.debugMask);

  const showChassis = hasDebugFlag(debugMask, DebugFlags.CHASSIS);
  const showWheels = hasDebugFlag(debugMask, DebugFlags.WHEELS);
  const showLoadBars = hasDebugFlag(debugMask, DebugFlags.LOAD_BARS);
  const showAntiRollBars = hasDebugFlag(debugMask, DebugFlags.ARB);
  const showSlipAngles = hasDebugFlag(debugMask, DebugFlags.SLIP);
  const showSprings = hasDebugFlag(debugMask, DebugFlags.RAYS);

  if (!hasSnapshot || !playerId) return null;

  const isVisiblePlayer = (debugPlayerId: string) =>
    playerScope === "all" || debugPlayerId === playerId;

  const chassis = (debug?.chassis ?? []).filter((item) =>
    isVisiblePlayer(item.player_id),
  );

  const wheels = (debug?.wheels ?? []).filter((item) =>
    isVisiblePlayer(item.player_id),
  );

  const suspensionRays = (
    showSprings ? (debug?.suspension_rays ?? []) : []
  ).filter((item) => isVisiblePlayer(item.player_id));

  const slipVectors = (debug?.slip_vectors ?? []).filter((item) =>
    isVisiblePlayer(item.player_id),
  );

  const loadBars = (debug?.load_bars ?? []).filter((item) =>
    isVisiblePlayer(item.player_id),
  );

  const arbLinks = (debug?.arb_links ?? []).filter((item) =>
    isVisiblePlayer(item.player_id),
  );

  /*
   * Keep wheel/ray pairing separate for each player.
   * A global wheels[index] lookup can connect player two's
   * spring to player one's wheel.
   */
  const wheelsByPlayer = new Map<string, typeof wheels>();

  for (const wheel of wheels) {
    const playerWheels = wheelsByPlayer.get(wheel.player_id) ?? [];

    playerWheels.push(wheel);
    wheelsByPlayer.set(wheel.player_id, playerWheels);
  }

  const nextRayIndexByPlayer = new Map<string, number>();

  const springs = suspensionRays.flatMap((ray) => {
    const wheelIndex = nextRayIndexByPlayer.get(ray.player_id) ?? 0;

    nextRayIndexByPlayer.set(ray.player_id, wheelIndex + 1);

    const wheel = wheelsByPlayer.get(ray.player_id)?.[wheelIndex];

    if (!ray.hit || !wheel) {
      return [];
    }

    const start = new THREE.Vector3(...ray.origin);
    const end = new THREE.Vector3(...wheel.center);

    const direction = new THREE.Vector3(...ray.direction).normalize();

    // This reference is ray reach minus tire radius (full droop plus the
    // server's contact tolerance); it is not the spring's rest length.
    const maximumSpringLength = Math.max(ray.length - wheel.radius, 0.001);

    // The server measures compression against suspension travel. Ray
    // reach includes full droop and contact tolerance, so it cannot supply
    // a second, equivalent compression formula. Use the backend result.
    const ratio = THREE.MathUtils.clamp(wheel.compression_ratio, 0, 1);

    const restEnd = start
      .clone()
      .addScaledVector(direction, maximumSpringLength);

    return [
      {
        start: start.toArray() as [number, number, number],
        end: end.toArray() as [number, number, number],
        restEnd: restEnd.toArray() as [number, number, number],
        ratio,
      },
    ];
  });

  return (
    <>
      {showLoadBars && <DebugAntiRollBarVisualizer links={loadBars} />}

      {showAntiRollBars && <DebugAntiRollBarVisualizer links={arbLinks} />}

      {showSlipAngles && <DebugSlipAngleVisualizer slips={slipVectors} />}

      {showSprings && (
        <DebugSpringVisualizer
          springs={springs}
          opacity1={0.8}
          opacity2={0.3}
        />
      )}

      {
        <>
          {showWheels && <DebugWheelVisualizer wheels={wheels} />}

          {showChassis &&
            chassis.map((item) => (
              <DebugChassisPose
                key={item.player_id}
                chassis={item}
                mode="collider"
              />
            ))}
        </>
      }
    </>
  );
}
