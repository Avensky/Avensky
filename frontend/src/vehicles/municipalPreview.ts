// Display-only equipment. The work-snapshot registry remains server-owned.
const previews = {
  "review-fire-engine": { tool: "Aerial ladder", glazing: "glass", search: "fire truck aerial ladder fire department rescue" },
  "review-street-sweeper": { tool: "Sweeper brushes", glazing: "Laminated cab glazing", search: "street cleaning sanitation public works road maintenance" },
} as const;

export function municipalPreview(id: string) {
  return Object.hasOwn(previews, id) ? previews[id as keyof typeof previews] : undefined;
}
