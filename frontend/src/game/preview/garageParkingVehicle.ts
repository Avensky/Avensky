import { resolveGarageVehicle, useProjectedVehicle } from "./garageProjection";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { useGarageParking } from "./garageParkingStore";

export function garageParkingVehicle(defaultHero: string) {
  return resolveGarageVehicle(defaultHero, null);
}

export function useGarageParkingVehicle() {
  const main = useHeroLoadouts(state => state.defaultHero);
  const departure = useGarageParking(state => state.departureHeroId);
  const projection = useProjectedVehicle();
  return resolveGarageVehicle(main, projection, departure);
}

export function startGarageVehicle() {
  useGarageParking.getState().start();
}
