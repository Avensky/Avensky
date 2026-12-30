import { testTravelAccess, type TravelAccess } from "./testTravel.ts";
import { create } from "zustand";
import type { MapSnapshot } from "../../store/world/worldStore";
import { admittedCityChart, installedStops, installedTeleports, residentialPins, type CityPoint, type CityStop } from "./cityChart";

type View = {
  key: string; world: number; revision: string;
  start: CityPoint; homes: ReturnType<typeof residentialPins>;
  stops: CityStop[];
  saturn?: boolean;
  travel?: TravelAccess;
  loading?: boolean;
  retry?: () => void;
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
  const pin: string | undefined = import.meta.env?.VITE_PRIVATE_REGIONAL_SURFACE_SHA256;
  // The mixed installation can send its street mask before garage markers
  // are available. Ordinary authored maps keep using their own lane graph.
  const mixed = homes.length > 0 || (!!pin && !source.regional_manifest &&
    source.authored_layout?.repeat === false && source.authored_layout.ground === false);
  const initial: View = { key, world, revision, homes, stops: [], start: { x: position[0], z: position[2] },
    streets: null, loading: mixed };
  useCityChart.setState({ view: initial });
  if (!mixed) return;

  async function load(view: View, retries: number) {
    const active = () => useCityChart.getState().view === view;
    if (!active()) return;
    try {
      const { requestSocial } = await import("../../net/socialClient");
      if (!active()) return;
      const receipt = await requestSocial("regional_installation_get", { world_id: view.world, road_overview: true });
      if (!active()) return;
      const streets = admittedCityChart(receipt, view.world, view.revision);
      if (!streets) throw new Error("No street overview for this room.");
      const stops = installedStops(source, receipt, pin);
      const teleports = installedTeleports(source, receipt, pin, globalThis.location?.origin ?? "");
      const saturn = teleports.some(site => site.id === "saturn-south");
      const travel = testTravelAccess(import.meta.env?.MODE, receipt, teleports);
      useCityChart.setState({ view: { ...view, streets, stops, saturn, travel, loading: false } });
    } catch {
      if (!active()) return;
      if (retries) {
        setTimeout(() => void load(view, retries - 1), 3000);
        return;
      }
      const failed: View = { ...view, loading: false, retry() {
        if (useCityChart.getState().view !== failed) return;
        const next = { ...initial };
        useCityChart.setState({ view: next });
        void load(next, 2);
      } };
      useCityChart.setState({ view: failed });
    }
  }
  void load(initial, 2);
}
