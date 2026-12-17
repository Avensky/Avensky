import type { WorldLayout } from "../document/layoutDocument.ts";

export function threeCityParkingLots(layout: WorldLayout) {
  const objects = new Map(layout.objects.map(o => [o.id, o]));
  const lots = new Map<string, {id: string; name: string; bays: number}>();
  for (const group of layout.groups ?? []) {
    const apron = objects.get(group.id + "-lot");
    if (apron?.piece !== "garage-apron" || !group.objectIds.includes(apron.id)) continue;
    const bays = group.objectIds.filter(id => objects.get(id)?.piece === "parking-bay").length;
    if (bays) lots.set(group.id, {id:apron.id, name:group.name, bays});
  }
  return lots;
}
