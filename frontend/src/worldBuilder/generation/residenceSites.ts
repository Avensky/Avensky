import garages from "./unifiedGarageLocations.json" with { type: "json" };

export const residenceSites = garages.locations.flatMap(site =>
  site.residence ? [{ id: site.id, district_id: site.district_id, residence: site.residence }] : [],
);

export function homeReviewLink(id: string) {
  return "/previews/harbor-homes.html#" + encodeURIComponent(id);
}
