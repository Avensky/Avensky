import { create } from "zustand";
import { garageCopyNumber } from "../../net/garageCopyContext.ts";
import { useSocialStore } from "../../store/social/socialStore";
import { HEROES } from "../../store/alpha/alphaStore";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { loadWorldEntry } from "../alpha/worldEntryLoading";
import { physicalGarage, currentOpenWorld } from "../social/openWorld";
import { projectedVehicle } from "./garageProjection";
import type { GarageDepartureTarget } from "./garageDepartureTarget";

// Pin the selected vehicle's copy before loading the world. A delayed selection
// can change its ride without changing the hero, career or bay projection.
function sameGarageChoice(heroId: string, vehicle = heroId) {
  const copy = garageCopyNumber(vehicle);
  const profile = useSocialStore.getState().view?.profile;
  const owner = profile?.id, career = profile?.active_character_id;
  const favorite = useHeroLoadouts.getState().defaultHero;
  const projection = projectedVehicle();
  // A saved trip or explicit workshop choice may override a different bay truck.
  // A receipt for that unrelated truck cannot invalidate the selected car.
  const checkBay = !projection || projection.id === heroId;
  return () => {
    const now = useSocialStore.getState().view?.profile;
    return now?.id === owner && now?.active_character_id === career &&
      useHeroLoadouts.getState().defaultHero === favorite && garageCopyNumber(vehicle) === copy &&
      (!checkBay || projectedVehicle() === projection);
  };
}

type Departure = {
  departurePhase: "arriving" | null;
  committingDeparture: boolean;
  departureTarget: GarageDepartureTarget | null;
  startDeparture(heroId: string, current: () => boolean, resume?: boolean): Promise<void>;
  cancelDeparture(): void;
  completeDeparture(): void;
};

let pending: AbortController | undefined;

/** One handoff from the static preview. Only the live room can move the car. */
export const useGarageParking = create<Departure>()((set, get) => ({
  departurePhase: null, committingDeparture: false, departureTarget: null,
  async startDeparture(heroId, current, resume = false) {
    if (pending || !current()) return;
    const view = useSocialStore.getState().view;
    const room = currentOpenWorld(view);
    const physical = physicalGarage(view);
    const model = HEROES.find(hero => hero.id === heroId)?.vehicle;
    const sameChoice = sameGarageChoice(heroId, model);
    const run = new AbortController();
    const { signal } = run;
    const active = () => {
      if (pending !== run || !current() || !sameChoice()) return false;
      const next = useSocialStore.getState().view;
      const destination = currentOpenWorld(next);
      return destination?.id === room?.id && destination?.map === room?.map &&
        physicalGarage(next)?.id === physical?.id;
    };
    const commit = (departureTarget: GarageDepartureTarget) => {
      if (active()) set({ committingDeparture: true, departureTarget });
    };
    pending = run;
    set({ departurePhase: "arriving" });
    try {
      const cancelled = new Promise<void>(resolve => {
        signal.addEventListener("abort", () => resolve(), { once: true });
      });
      const handoff = { signal, commit, resume: !!physical && resume };
      const enter = async () => {
        if (!model) {
          const { launchGarageFleet } = await import("../social/launchGarageFleet");
          if (active()) await launchGarageFleet(heroId, active, handoff);
        } else {
          const { driveIntoOpenWorld } = await loadWorldEntry(signal);
          if (active()) await driveIntoOpenWorld(heroId, active, handoff);
        }
      };
      await Promise.race([cancelled, enter()]);
    } catch (error) {
      if (active()) throw error;
    } finally {
      // A successful transition switches screens. Keep its target until the
      // matching world frame paints. A superseded attempt cannot clear a retry.
      if (pending === run && (!get().committingDeparture || current())) get().completeDeparture();
    }
  },
  cancelDeparture() {
    if (!get().committingDeparture) get().completeDeparture();
  },
  completeDeparture() {
    const run = pending;
    pending = undefined;
    set({ departurePhase: null, committingDeparture: false, departureTarget: null });
    run?.abort();
  },
}));
