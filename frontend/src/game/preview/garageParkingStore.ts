import { create } from "zustand";
import { useSocialStore } from "../../store/social/socialStore";
import { HEROES } from "../../store/alpha/alphaStore";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { loadWorldEntry, reloadGameFiles, worldEntryFailure } from "../alpha/worldEntryLoading";
import { startGarageDepartureAudio } from "./garageDepartureAudio";
import type { ParkingInput } from "./garageParkingPhysics";

const neutral = (): ParkingInput => ({ throttle: 0, steer: 0, brake: 0 });
const inputs = { keyboard: neutral(), controller: neutral(), touch: neutral() };
type Source = keyof typeof inputs;
let invalidate: (() => void) | undefined;
export function bindParkingWake(wake: () => void) {
  invalidate = wake;
  return () => { if (invalidate === wake) invalidate = undefined; };
}
export function setParkingInput(source: Source, throttle = 0, steer = 0, brake = 0) {
  const input = inputs[source];
  if (throttle === input.throttle && steer === input.steer && brake === input.brake) return;
  Object.assign(input, { throttle, steer, brake });
  invalidate?.();
}
export function readParkingInput(): ParkingInput {
  return {
    throttle: inputs.keyboard.throttle || inputs.touch.throttle || inputs.controller.throttle,
    steer: inputs.keyboard.steer || inputs.touch.steer || inputs.controller.steer,
    brake: Math.max(inputs.keyboard.brake, inputs.touch.brake, inputs.controller.brake),
  };
}
export function clearParkingInput() {
  for (const source of Object.keys(inputs) as Source[]) setParkingInput(source);
}

export type DeparturePhase = "boarding" | "rolling" | "outside";
export type GarageParkingView = "chase" | "driver";
type Cinematic = {
  abort: AbortController;
  audio?: ReturnType<typeof startGarageDepartureAudio>;
  exit: () => void;
  fail: (reason: Error) => void;
};
let cinematic: Cinematic | undefined;
export const garageDepartureAudio = () => cinematic?.audio;

// Pin identity before the lazy import, not after it finally arrives. A roster
// switch while code is in flight cannot deploy the old car for a new career.
function sameGarageChoice() {
  const profile = useSocialStore.getState().view?.profile;
  const owner = profile?.id, career = profile?.active_character_id;
  const favorite = useHeroLoadouts.getState().defaultHero;
  return () => {
    const now = useSocialStore.getState().view?.profile;
    return now?.id === owner && now?.active_character_id === career && useHeroLoadouts.getState().defaultHero === favorite;
  };
}

type Parking = {
  departurePhase: DeparturePhase | null;
  committingDeparture: boolean;
  startDeparture(heroId: string, current: () => boolean): Promise<void>;
  finishBoarding(): void;
  reachApron(): void;
  failDeparture(message: string): void;
  cancelDeparture(): void;
  completeDeparture(): void;
  driving: boolean; joining: boolean; error: string; reloadRequired: boolean;
  cameraView: GarageParkingView;
  cycleCamera(): void;
  start(): void; park(): void; leave(): void; clearError(): void; depart(heroId: string): Promise<void>; retryDeparture(heroId: string): void;
};
let attempt = 0;
export const useGarageParking = create<Parking>()((set, get) => ({
  driving: false, joining: false, error: "", reloadRequired: false, cameraView: "chase",
  departurePhase: null, committingDeparture: false,
  async startDeparture(heroId, current) {
    if (get().driving || cinematic) return;
    let exit!: () => void, fail!: (reason: Error) => void;
    const outside = new Promise<void>((resolve, reject) => { exit = resolve; fail = reject; });
    // A blocked parking path may be reported before the network module arrives.
    void outside.catch(() => {});
    const run: Cinematic = { abort: new AbortController(), exit, fail };
    cinematic = run;
    const vehicleId = HEROES.find(hero => hero.id === heroId)?.vehicle;
    if (vehicleId) run.audio = startGarageDepartureAudio(run.abort.signal, vehicleId);
    const sameChoice = sameGarageChoice();
    const active = () => cinematic === run && current() && sameChoice();
    clearParkingInput();
    set({ departurePhase: "boarding", committingDeparture: false, error: "", reloadRequired: false });
    invalidate?.();
    try {
      const cancelled = new Promise<undefined>(resolve => {
        run.abort.signal.addEventListener("abort", () => resolve(undefined), { once: true });
      });
      const runtime = await Promise.race([cancelled, loadWorldEntry(run.abort.signal)]);
      if (!runtime || !active()) return;
      const { driveIntoOpenWorld } = runtime;
      await Promise.race([cancelled, driveIntoOpenWorld(heroId, active, {
        signal: run.abort.signal, outside,
        commit: () => set({ committingDeparture: true }),
      })]);
    } catch (error) {
      if (active()) throw error;
    } finally {
      // The first painted live world releases the final garage shot.
      if (cinematic === run && (!get().committingDeparture || current())) get().completeDeparture();
    }
  },
  finishBoarding() {
    if (get().departurePhase === "boarding") set({ departurePhase: "rolling" });
    invalidate?.();
  },
  reachApron() {
    if (get().departurePhase !== "rolling") return;
    set({ departurePhase: "outside" });
    cinematic?.exit();
  },
  failDeparture(message) { cinematic?.fail(Error(message)); },
  cancelDeparture() {
    if (!get().committingDeparture) get().completeDeparture();
  },
  completeDeparture() {
    if (!cinematic) {
      if (get().committingDeparture) get().leave();
      return;
    }
    cinematic.abort.abort();
    cinematic.exit();
    cinematic = undefined;
    set({ departurePhase: null, committingDeparture: false });
    invalidate?.();
  },
  start() {
    if (get().driving || cinematic) return;
    clearParkingInput();
    set({ driving: true, joining: false, error: "", reloadRequired: false, cameraView: "chase" });
    invalidate?.();
  },
  cycleCamera() {
    const state = get();
    if (!state.driving || state.joining || state.departurePhase) return;
    set({ cameraView: state.cameraView === "chase" ? "driver" : "chase" });
    invalidate?.();
  },
  park() {
    if (!get().joining) get().leave();
  },
  leave() {
    ++attempt;
    clearParkingInput();
    set({ driving: false, joining: false, committingDeparture: false, error: "", reloadRequired: false, cameraView: "chase" });
    invalidate?.();
  },
  clearError() { set({ error: "", reloadRequired: false }); },
  retryDeparture(heroId) {
    if (!get().driving || get().joining || !get().error) return;
    if (get().reloadRequired) { clearParkingInput(); reloadGameFiles(); }
    else void get().depart(heroId);
  },
  async depart(heroId) {
    if (!get().driving || get().joining) return;
    const ticket = ++attempt;
    const sameChoice = sameGarageChoice();
    const ownsAttempt = () => attempt === ticket && get().driving;
    const current = () => ownsAttempt() && sameChoice();
    set({ joining: true, error: "", reloadRequired: false });
    clearParkingInput();
    try {
      const { driveIntoOpenWorld } = await loadWorldEntry();
      if (current()) await driveIntoOpenWorld(heroId, current, undefined,
        () => set({ committingDeparture: true }));
    } catch (error) {
      if (current()) set(worldEntryFailure(error));
    } finally {
      if (ownsAttempt()) set({ joining: false });
      invalidate?.();
    }
  },
}));
