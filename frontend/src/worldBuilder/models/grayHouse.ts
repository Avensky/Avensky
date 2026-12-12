/** Keep a furnished room visible without consuming the general building budget. */
export function nearbyGrayHouse(
  candidates: readonly {id: string; distance: number}[],
  detail: "low" | "auto" | "high",
  active: ReadonlySet<string>,
) {
  const radius = detail === "low" ? 16 : 32;
  return candidates.filter(item => item.distance < radius + (active.has(item.id) ? 4 : 0))
    .sort((a,b) => a.distance - b.distance || a.id.localeCompare(b.id))
    .slice(0, detail === "high" ? 24 : 12).map(item => item.id);
}
