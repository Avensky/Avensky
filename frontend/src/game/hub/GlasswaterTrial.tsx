import { useEffect, useRef, useState } from "react";
import { useMotionView, type MotionState } from "../../store/session/networkViews";
import { useWorldStore } from "../../store/world/worldStore";
import {
  crossesGlassGate,
  glassGates,
  onGlasswaterCourse,
} from "../../worldBuilder/generation/glasswaterCourse.mjs";

type Position = [number, number, number];

interface Lap {
  startedAt: number;
  nextGate: number;
  previousPosition: Position;
  roomId: number | null;
  vehicleId: string;
  lastSampleAt: number;
}

const startGate = glassGates[0];
const accessRoadId = "south-bay-glass-run-access";

function nearStartGrid(position: Position) {
  const horizontalDistance = Math.hypot(position[0] - startGate[0], position[2] - startGate[2]);
  const heightAboveRoad = position[1] - startGate[1];
  return horizontalDistance < 12 && Math.abs(heightAboveRoad - 1.1) < 3;
}

function simulationTime(state: MotionState) {
  return state.snapshot?.simulation_time_s ?? (state.tick ?? 0) * (state.snapshot?.tick_dt_s ?? 1 / 60);
}

export function GlasswaterTrial({ visible }: { visible: boolean }) {
  const installed = useWorldStore(({ map }) => (
    map?.map_id === "binational_practice" && (
      map.authored_layout?.objects.some(object => object.id === accessRoadId) ||
      map.regional_manifest?.sectors.some(sector => sector.object_ids.includes(accessRoadId))
    )
  ));

  const currentLap = useRef<Lap | null>(null);
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    function endLap(result: string) {
      currentLap.current = null;
      setActive(false);
      setMessage(result);
    }

    if (!installed) {
      endLap("");
      setReady(false);
      return;
    }

    let lastTick: number | null = null;

    function observeMotion() {
      const state = useMotionView.getState();
      if (state.tick === lastTick && state.connected) return;
      lastTick = state.tick;

      const driver = state.getMe();
      if (!state.connected || !driver?.vehicle_id || !driver.wheels?.length) {
        endLap("");
        setReady(false);
        return;
      }

      const position = driver.position;
      const lap = currentLap.current;
      setReady(nearStartGrid(position) && !lap);
      if (!lap) {
        setActive(false);
        return;
      }

      const now = simulationTime(state);
      const elapsedSinceSample = now - lap.lastSampleAt;
      const previous = lap.previousPosition;
      const distanceSinceSample = Math.hypot(
        position[0] - previous[0],
        position[1] - previous[1],
        position[2] - previous[2],
      );
      if (
        lap.roomId !== state.room_id ||
        lap.vehicleId !== driver.vehicle_id ||
        elapsedSinceSample < 0 ||
        elapsedSinceSample > 3 ||
        distanceSinceSample > 50 ||
        !onGlasswaterCourse(position)
      ) {
        endLap("Lap ended · return to the Strand grid");
        return;
      }

      const elapsed = (now - lap.startedAt).toFixed(1) + " s";
      if (crossesGlassGate(previous, position, lap.nextGate)) {
        lap.nextGate++;
        if (lap.nextGate > glassGates.length) {
          endLap("Finished · " + elapsed);
          return;
        }
      }

      lap.previousPosition = position;
      lap.lastSampleAt = now;
      const target = glassGates[lap.nextGate % glassGates.length];
      const distance = Math.round(Math.hypot(target[0] - position[0], target[2] - position[2]));
      setMessage(`Gate ${lap.nextGate}/${glassGates.length} · ${distance} m · ${elapsed}`);
    }

    observeMotion();
    const unsubscribe = useMotionView.subscribe(observeMotion);
    return () => {
      unsubscribe();
      currentLap.current = null;
    };
  }, [installed]);

  function startLap() {
    const state = useMotionView.getState();
    const driver = state.getMe();
    if (!driver?.vehicle_id || !nearStartGrid(driver.position) || !driver.wheels?.length) return;

    const now = simulationTime(state);
    currentLap.current = {
      startedAt: now,
      nextGate: 1,
      previousPosition: driver.position,
      roomId: state.room_id,
      vehicleId: driver.vehicle_id,
      lastSampleAt: now,
    };
    setActive(true);
    setReady(false);
    setMessage("Go · head north");
  }

  function dismissLap() {
    currentLap.current = null;
    setActive(false);
    setMessage("");
  }

  if (!visible || !installed || (!ready && !message)) return null;

  return (
    <aside className="career-course-hud" aria-label="Glasswater race">
      <div>
        <strong>Glasswater over–under</strong>
        <span>{message || "Silver Strand start · head north through the first gate"}</span>
      </div>
      {ready ? (
        <button type="button" onClick={startLap}>Start lap</button>
      ) : (
        <button type="button" onClick={dismissLap}>{active ? "End lap" : "Dismiss"}</button>
      )}
    </aside>
  );
}
