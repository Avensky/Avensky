import { physicalGarage } from "../social/openWorld";
import { currentGarageVehicle, projectedVehicle } from "./garageProjection";
import { create } from "zustand";
import { advanceSteering } from "../../controls/steeringRamp.ts";
import { garageCopyNumber } from "../../net/garageCopyContext.ts";
import { useSocialStore } from "../../store/social/socialStore";
import { HEROES } from "../../store/alpha/alphaStore";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { loadWorldEntry, reloadGameFiles, worldEntryFailure } from "../alpha/worldEntryLoading";
import { startGarageDepartureAudio } from "./garageDepartureAudio";
import type { ParkingInput } from "./garageParkingPhysics";
import type { GarageDepartureTarget } from "./garageDepartureTarget";

const changedVehicle = "Your selected vehicle changed. Park and return to the hologram.";
const neutral = (): ParkingInput => ({ throttle: 0, steer: 0, brake: 0 });
const inputs = { keyboard: neutral(), controller: neutral(), touch: neutral() };
type Source = keyof typeof inputs;
const steeringOwner = () => inputs.keyboard.steer ? "keyboard" : inputs.touch.steer ? "touch" : null;
let manualSteer = 0;
let invalidate: (() => void) | undefined;
export function bindParkingWake(wake: () => void) {
  invalidate = wake;
  return () => { if (invalidate === wake) invalidate = undefined; };
}
export function setParkingInput(source: Source, throttle = 0, steer = 0, brake = 0) {
  const input = inputs[source];
  if (throttle === input.throttle && steer === input.steer && brake === input.brake) return;
  const owner = steeringOwner();
  Object.assign(input, { throttle, steer, brake });
  if (steeringOwner() !== owner) manualSteer = 0;
  invalidate?.();
}
export function readParkingInput(): ParkingInput {
  return {
    throttle: inputs.keyboard.throttle || inputs.touch.throttle || inputs.controller.throttle,
    steer: inputs.keyboard.steer || inputs.touch.steer || inputs.controller.steer,
    brake: Math.max(inputs.keyboard.brake, inputs.touch.brake, inputs.controller.brake),
  };
}
// Only the manual driving frame advances the ramp. Reading raw intent for
// menus or diagnostics must not rotate the car or consume a time step.
export function parkingDriveInput(seconds: number): ParkingInput {
  const input = readParkingInput();
  if (steeringOwner()) {
    // The garage integrates a constant angle over the entire frame. Use the
    // midpoint so a 30 Hz tap travels as far as the same tap at 120 Hz.
    const next = advanceSteering(manualSteer, input.steer, seconds);
    input.steer = (manualSteer + next) / 2;
    manualSteer = next;
  }
  return input;
}
export function clearParkingInput() {
  manualSteer = 0;
  for (const source of Object.keys(inputs) as Source[]) setParkingInput(source);
}

export type DeparturePhase = "arriving" | "boarding" | "rolling" | "outside";
export type GarageParkingView = "chase" | "driver";
type Cinematic = {
  abort: AbortController;
  audio?: ReturnType<typeof startGarageDepartureAudio>;
  exit: () => void;
  fail: (reason: Error) => void;
};
let cinematic: Cinematic | undefined;
export const garageDepartureAudio = () => cinematic?.audio;

// Pin the boarded hero's copy before loading the world. A delayed selection
// can change its ride without changing the hero, career or bay projection.
function sameGarageChoice(vehicle: string | undefined) {
  const copy = vehicle ? garageCopyNumber(vehicle) : undefined;
  const profile = useSocialStore.getState().view?.profile;
  const owner = profile?.id, career = profile?.active_character_id;
  const favorite = useHeroLoadouts.getState().defaultHero;
  const projection = projectedVehicle();
  return () => {
    const now = useSocialStore.getState().view?.profile;
    return now?.id === owner && now?.active_character_id === career &&
      useHeroLoadouts.getState().defaultHero === favorite && projectedVehicle() === projection &&
      (!vehicle || garageCopyNumber(vehicle) === copy);
  };
}

type Parking = {
  departurePhase: DeparturePhase | null;
  departureHeroId: string | null;
  committingDeparture: boolean;
  departureTarget: GarageDepartureTarget | null;
  startDeparture(heroId: string, current: () => boolean, resume?: boolean): Promise<void>;
  vehicleLoadAttempt: number;
  vehicleLoadFailed: boolean;
  failVehicleLoad(reason: Error | string): void;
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
let boarded: { heroId: string; current: () => boolean } | null = null;
export const useGarageParking = create<Parking>()((set, get) => ({
  driving: false, joining: false, error: "", reloadRequired: false, cameraView: "chase",
  vehicleLoadAttempt: 0, vehicleLoadFailed: false,
  departurePhase: null, departureHeroId: null, committingDeparture: false, departureTarget: null,
  async startDeparture(heroId, current, resume = false) {
    if (get().driving || cinematic) return;
    let exit!: () => void, fail!: (reason: Error) => void;
    const outside = new Promise<void>((resolve, reject) => { exit = resolve; fail = reject; });
    // A blocked parking path may be reported before the network module arrives.
    void outside.catch(() => {});
    const run: Cinematic = { abort: new AbortController(), exit, fail };
    cinematic = run;
    const vehicleId = HEROES.find(hero => hero.id === heroId)?.vehicle;
    const room = physicalGarage(useSocialStore.getState().view);
    if (room) run.exit();
    else if (vehicleId) run.audio = startGarageDepartureAudio(run.abort.signal, vehicleId);
    const sameChoice = sameGarageChoice(vehicleId ?? (room ? heroId : undefined));
    const active = () => cinematic === run && current() && sameChoice() &&
      (!room || physicalGarage(useSocialStore.getState().view)?.id === room.id);
    clearParkingInput();
    set({ departurePhase: room ? "arriving" : "boarding", departureHeroId: room ? null : heroId, committingDeparture: false, departureTarget: null, error: "", reloadRequired: false,
      vehicleLoadAttempt: get().vehicleLoadAttempt + 1, vehicleLoadFailed: false });
    invalidate?.();
    try {
      const cancelled = new Promise<undefined>(resolve => {
        run.abort.signal.addEventListener("abort", () => resolve(undefined), { once: true });
      });
      const commit = (departureTarget: GarageDepartureTarget) => set({ committingDeparture: true, departureTarget });
      if (room && !vehicleId) {
        const fleet = await Promise.race([cancelled, import("../social/launchGarageFleet")]);
        if (fleet && active()) await fleet.launchGarageFleet(heroId, active, { resume, commit, signal: run.abort.signal });
        return;
      }
      // Asset/path failures can happen while the entry module itself is still
      // loading. Reject immediately; reaching the apron still waits for code.
      const failed = outside.then(() => new Promise<never>(() => {}));
      const runtime = await Promise.race([cancelled, failed, loadWorldEntry(run.abort.signal)]);
      if (!runtime || !active()) return;
      const { driveIntoOpenWorld } = runtime;
      await Promise.race([cancelled, driveIntoOpenWorld(heroId, active, {
        signal: run.abort.signal, outside, commit, resume: Boolean(room && resume),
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
  failVehicleLoad(reason) {
    const cause = reason instanceof Error ? reason : Error(reason);
    const failure = worldEntryFailure(cause);
    const message = failure.reloadRequired ? failure.error : typeof reason === "string" ? reason
      : "Your vehicle could not finish loading. Try again to load the detailed car.";
    clearParkingInput();
    set({ vehicleLoadFailed: true, ...(get().driving ? { error: message, reloadRequired: failure.reloadRequired } : {}) });
    cinematic?.fail(failure.reloadRequired ? cause : Error(message));
  },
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
    set({ departurePhase: null, departureHeroId: null, committingDeparture: false, departureTarget: null });
    invalidate?.();
  },
  start() {
    if (physicalGarage(useSocialStore.getState().view) || get().driving || cinematic) return;
    const { heroId, model } = currentGarageVehicle();
    boarded = { heroId, current: sameGarageChoice(model) };
    clearParkingInput();
    set({ driving: true, joining: false, departureTarget: null, error: "", reloadRequired: false, cameraView: "chase",
      vehicleLoadAttempt: get().vehicleLoadAttempt + 1, vehicleLoadFailed: false });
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
    boarded = null;
    ++attempt;
    clearParkingInput();
    set({ driving: false, joining: false, committingDeparture: false, departureTarget: null, error: "", reloadRequired: false, cameraView: "chase", vehicleLoadFailed: false });
    invalidate?.();
  },
  clearError() { set({ error: "", reloadRequired: false }); },
  retryDeparture(heroId) {
    if (!get().driving || get().joining || !get().error) return;
    if (get().reloadRequired) { clearParkingInput(); reloadGameFiles(); return; }
    if (get().vehicleLoadFailed) {
      // Loading the parked car is separate from crossing the garage shutter.
      // Retrying its art must not admit/spawn a vehicle still inside the bay.
      set({ vehicleLoadAttempt: get().vehicleLoadAttempt + 1, vehicleLoadFailed: false, error: "", reloadRequired: false });
      invalidate?.();
      return;
    }
    void get().depart(heroId);
  },
  async depart(heroId) {
    if (!get().driving || get().joining) return;
    const ticket = ++attempt;
    const driver = boarded;
    const ownsAttempt = () => attempt === ticket && get().driving;
    const current = () => ownsAttempt() && !!driver && driver.current() &&
      currentGarageVehicle().heroId === driver.heroId;
    set({ joining: true, error: "", reloadRequired: false });
    clearParkingInput();
    try {
      // The authority requires a separate stock-fleet admission. Never translate
      // a projected truck to the account default or a BRZ at the shutter.
      if (!current() || driver?.heroId !== heroId)
        throw Error(changedVehicle);
      let entered = false;
      if (currentGarageVehicle().craft) {
        const { launchGarageFleet } = await import("../social/launchGarageFleet");
        if (current()) entered = await launchGarageFleet(heroId, current);
      } else {
        const { driveIntoOpenWorld } = await loadWorldEntry();
        if (current()) entered = await driveIntoOpenWorld(heroId, current, undefined,
          departureTarget => set({ committingDeparture: true, departureTarget }));
      }
      if (!entered && current() && !get().committingDeparture)
        throw Error("The garage connection changed. Try Drive Out again.");
    } catch (error) {
      if (ownsAttempt()) set(worldEntryFailure(error));
    } finally {
      if (ownsAttempt()) {
        // A different career or car cannot inherit the old driver's apron,
        // retry prompt or failure. Release it just like a cancelled drive.
        if (!current() && !get().committingDeparture) get().leave();
        else set({ joining: false });
      }
      invalidate?.();
    }
  },
}));
