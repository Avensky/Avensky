import { useEffect, useMemo, useRef, useState } from "react";
import { useMotionView, type MotionState } from "../../store/session/networkViews";
import { useWorldStore } from "../../store/world/worldStore";
import { crossesLoganGate, lapGates, lapStreets, nearLoganStart, onLoganCourse } from "./loganLap";

type Position = [number, number, number];

interface Lap {
  startedAt: number;
  nextGate: number;
  previousPosition: Position;
  roomId: number | null;
  vehicleId: string;
  lastSampleAt: number;
}

function simulationTime(state: MotionState) {
  return state.snapshot?.simulation_time_s ?? (state.tick ?? 0) * (state.snapshot?.tick_dt_s ?? 1 / 60);
}

export function LoganTrial({ visible }: { visible: boolean }) {
  const map = useWorldStore(s=>s.map);
  const installed = useMemo(()=>map?.map_id === "binational_practice" &&
    lapStreets.every(id=>map.authored_layout?.objects.some(o=>o.id===id) ||
      map.regional_manifest?.sectors.some(sector=>sector.object_ids.includes(id))),[map]);
  return installed ? <InstalledLoganTrial visible={visible} /> : null;
}
function atStartGrid(state: MotionState) {
  const driver = state.getMe();
  return Boolean(state.connected && driver?.vehicle_id && driver.wheels?.length &&
    driver.room_id === state.room_id && nearLoganStart(driver.position));
}

function InstalledLoganTrial({ visible }: { visible: boolean }) {
  const currentLap = useRef<Lap | null>(null);
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const ready = useMotionView(atStartGrid) && !active;

  useEffect(() => {
    function endLap(result: string) {
      currentLap.current = null;
      setActive(false);
      setMessage(result);
    }

    function observeMotion(state: MotionState) {
      const driver = state.getMe();
      if (!state.connected || !driver?.vehicle_id || !driver.wheels?.length || driver.room_id !== state.room_id) {
        endLap("");
        return;
      }

      const position = driver.position;
      const lap = currentLap.current;
      if (!lap) return;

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
        elapsedSinceSample > 1 ||
        distanceSinceSample > 25 ||
        !onLoganCourse(position)
      ) {
        endLap("Lap ended · return to Imperial Avenue");
        return;
      }

      const elapsed = (now - lap.startedAt).toFixed(2) + " s";
      if (crossesLoganGate(previous, position, lap.nextGate)) {
        if(lap.nextGate===0) lap.startedAt=now;
        lap.nextGate++;
        if (lap.nextGate > lapGates.length) {
          endLap("Finished · " + elapsed);
          return;
        }
      }

      lap.previousPosition = position;
      lap.lastSampleAt = now;
      const target = lapGates[lap.nextGate % lapGates.length];
      const distance = Math.round(Math.hypot(target.x - position[0], target.z - position[2]));
      const last = lapGates[(lap.nextGate+lapGates.length-1)%lapGates.length];
      const corner = last.direction!==target.direction &&
        (position[0]-last.x)*last.dx+(position[2]-last.z)*last.dz < last.length/2-4;
      const cue = corner ? "Right turn · head " + target.direction : target.direction + " " + Math.round(distance*3.28084) + " ft";
      setMessage(lap.nextGate ? `${lap.nextGate}/${lapGates.length} · ${cue} · ${elapsed}` : "Drive east across the start");
    }

    const unsubscribe = useMotionView.subscribe(observeMotion);
    return () => {
      unsubscribe();
      currentLap.current = null;
    };
  }, []);

  function startLap() {
    const state = useMotionView.getState();
    const driver = state.getMe();
    if (!driver?.vehicle_id || currentLap.current || !atStartGrid(state)) return;

    const now = simulationTime(state);
    currentLap.current = {
      startedAt: now,
      nextGate: 0,
      previousPosition: driver.position,
      roomId: state.room_id,
      vehicleId: driver.vehicle_id,
      lastSampleAt: now,
    };
    setActive(true);
    setMessage("Drive east across the start");
  }

  function dismissLap() {
    currentLap.current = null;
    setActive(false);
    setMessage("");
  }

  if (!visible || (!ready && !message)) return null;

  return (
    <aside className="career-course-hud" aria-label="Logan race">
      <div>
        <strong>Logan Heights circuit</strong>
        <span>{message || "Clockwise · keep right at each gate"}</span>
      </div>
      {ready ? (
        <button type="button" onClick={startLap}>Start lap</button>
      ) : (
        <button type="button" onClick={dismissLap}>{active ? "End lap" : "Dismiss"}</button>
      )}
    </aside>
  );
}
