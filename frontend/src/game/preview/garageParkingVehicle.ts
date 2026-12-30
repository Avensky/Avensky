import { HEROES } from "../../store/alpha/alphaStore";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { vehicleSystems } from "../../vehicles/vehicleSystems";
import { stagingRoadViewRequested } from "./garageBudget";
import { useGarageParking } from "./garageParkingStore";

const loanCar = HEROES.find(hero => hero.id === "brz")!;

/** The physical parking bay and the Open World hand-off share the same road vehicle. */
export function garageParkingVehicle(defaultHero: string) {
  const saved = HEROES.find(hero => hero.id === defaultHero);
  // The overhead renderer is BRZ-only. Borrow the car for this view without
  // writing the account's favorite or changing its vehicle configuration.
  const hero = !stagingRoadViewRequested() && saved && vehicleSystems(saved.vehicle) === "road" ? saved : loanCar;
  return { model: hero.vehicle, heroId: hero.id, name: hero.name, loaner: hero !== saved };
}

export function useGarageParkingVehicle() {
  const main = useHeroLoadouts(state => state.defaultHero);
  const departure = useGarageParking(state => state.departureHeroId);
  return garageParkingVehicle(departure ?? main);
}
