import { resolveGarageVehicle, useProjectedVehicle } from "./garageProjection";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";

export function garageParkingVehicle(defaultHero: string) {
  return resolveGarageVehicle(defaultHero, null);
}

export function useGarageParkingVehicle() {
  const main = useHeroLoadouts(state => state.defaultHero);
  const projection = useProjectedVehicle();
  return resolveGarageVehicle(main, projection);
}
