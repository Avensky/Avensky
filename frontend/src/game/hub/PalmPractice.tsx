import { useEffect } from "react";
import { create } from "zustand";
import { admittedSurfaces } from "../../reviews/driveFrame";
import { useMotionView, type MotionState } from "../../store/session/networkViews";
import { useWorldStore } from "../../store/world/worldStore";
import { useUIStore } from "../../store/menus/uiStore";
import { palmWestInstallations } from "../../world/regionalSurface";
import { useHubStore } from "./hubStore";
import { nearStart, practiceRole, practiceRun, type RunDirection } from "./palmPracticeRun";

type Practice = {
  role: NonNullable<ReturnType<typeof practiceRole>>;
  info: ReturnType<ReturnType<typeof practiceRun>> | null;
  choose: (direction: RunDirection | null) => void;
};
const usePractice = create<{ current: Practice | null }>(() => ({ current: null }));

// Follow the live driver even while the phone is open. On room, vehicle,
// surface or connection changes the old practice session is discarded.
export function PalmPracticeSession() {
  const map = useWorldStore(s => s.map);
  const room = useMotionView(s => s.room_id);
  const player = useMotionView(s => s.playerId);
  const vehicle = useMotionView(s => {
    if (!s.connected || !s.snapshot || s.snapshot.match_state || room == null ||
        map?.map_id !== "binational_practice" || map.combat_world_id !== room) return;
    const car = s.getMe();
    if (!car?.vehicle_id || car.id !== player || car.room_id !== room || car.health?.defeated ||
        !practiceRole(car.vehicle_id)) return;
    const manifest = admittedSurfaces.get(map);
    if (manifest && palmWestInstallations.has(manifest)) return car.vehicle_id;
  });
  const walking = useHubStore(s => s.world === room && !!s.actors[player]);
  useEffect(() => {
    const role = practiceRole(vehicle);
    if (!vehicle || !role || walking) return;
    let run: ReturnType<typeof practiceRun> | undefined;
    let offer = true;
    function choose(direction: RunDirection | null) {
      offer = false;
      run = direction && vehicle ? practiceRun(vehicle, direction) : undefined;
      update(useMotionView.getState());
    }
    function update(state: MotionState) {
      const car = state.getMe();
      if (!role || !car || !state.snapshot || !state.connected || state.room_id !== room ||
          car.id !== player || car.room_id !== room || car.vehicle_id !== vehicle || car.health?.defeated) return;
      if (offer && vehicle) {
        const direction = nearStart(role, car);
        if (direction) {
          offer = false;
          run = practiceRun(vehicle, direction);
        }
      }
      const info = run?.(car, state.snapshot) ?? null;
      const prior = usePractice.getState().current;
      if (prior && prior.info?.title === info?.title && prior.info?.message === info?.message) return;
      usePractice.setState({ current: { role, info, choose } });
    }
    update(useMotionView.getState());
    const off = useMotionView.subscribe(update);
    return () => {
      off();
      usePractice.setState({ current: null });
    };
  }, [map, player, room, vehicle, walking]);
  return null;
}

export function PalmPracticeHud() {
  const run = usePractice(s => s.current);
  if (!run?.info) return null;
  return <aside className="career-course-hud" aria-label="Palm Avenue practice">
    <div><strong>{run.info.title}</strong><span>{run.info.message}</span></div>
    <button type="button" onClick={() => run.choose(null)}>{run.info.done ? "Done" : "End"}</button>
  </aside>;
}

export function PalmPracticeControls() {
  const run = usePractice(s => s.current);
  if (!run) return null;
  return <>
    <h2 className="phone-travel-heading">Palm Avenue · {run.role} practice</h2>
    <p className="phone-app-status">Use the outer traffic lane. Stop at each {run.role === "Bus" ? "green BUS" : "amber LOAD"} sign for three seconds. Simulated work only. No fare or pay.</p>
    {run.info && <button type="button" className="phone-app-row" onClick={() => run.choose(null)}>
      <span><strong>{run.info.done ? "Finish" : "End practice"}</strong><small>{run.info.title} · {run.info.message}</small></span>
    </button>}
    {(!run.info || run.info.done) && (["west","east"] as const).map(direction =>
      <button key={direction} type="button" className="phone-app-row" onClick={() => {
        run.choose(direction);
        useUIStore.getState().backToParentMenu();
      }}>
        <span><strong>{direction === "west" ? "Westbound · 18th to 9th" : "Eastbound · 9th to 18th"}</strong>
          <small>Drive to the first of five stops on Palm Avenue</small></span>
      </button>)}
  </>;
}
