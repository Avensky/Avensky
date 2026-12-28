import { create } from "zustand";
import type { MapSnapshot } from "../../store/world/worldStore";
import { admittedCityChart, installedStops, residentialPins, type CityPoint, type CityStop } from "./cityChart";

type View = {
  key: string; world: number; revision: string;
  start: CityPoint; homes: ReturnType<typeof residentialPins>;
  stops: CityStop[];
  streets: ReturnType<typeof admittedCityChart>;
};
export const useCityChart = create<{ view: View | null }>(() => ({ view: null }));

// A single request per deployment shared by the M map, HUD, phone and console.
// A late response after a transfer must never paint the previous room.
export function syncCityChart(key: string | null, map: MapSnapshot | null, position?: number[]) {
  const current = useCityChart.getState().view;
  const world = map?.combat_world_id, revision = map?.map_revision;
  if (!key || !map || world == null || !revision) {
    if (current) useCityChart.setState({ view: null });
    return;
  }
  if (current?.key === key && current.world === world && current.revision === revision) return;
  if (!position || !Number.isFinite(position[0]) || !Number.isFinite(position[2])) return;
  const source = map;
  const homes = residentialPins(source);
  const view: View = { key, world, revision, homes, stops: [], start: { x: position[0], z: position[2] }, streets: null };
  useCityChart.setState({ view });
  if (!homes.length) return; // Ordinary city layouts already carry their own lane graph.
  async function load(retries: number) {
    if (useCityChart.getState().view !== view) return;
    try {
      const { requestSocial } = await import("../../net/socialClient");
      if (useCityChart.getState().view !== view) return;
      const receipt = await requestSocial("regional_installation_get", { world_id: view.world, road_overview: true });
      if (useCityChart.getState().view !== view) return;
      const streets = admittedCityChart(receipt, view.world, view.revision);
      if (streets) {
        const stops = installedStops(source, receipt, import.meta.env.VITE_PRIVATE_REGIONAL_SURFACE_SHA256);
        useCityChart.setState({ view: { ...view, streets, stops } });
      }
    } catch {
      if (retries && useCityChart.getState().view === view) setTimeout(() => void load(retries - 1), 3000);
    }
  }
  void load(2);
}
