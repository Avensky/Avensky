// Shared by the workshop UI and the measured road-light dispatcher.
export function hasServiceLights(id: string) {
  return id === "stage-van" || id === "stage-heavy-truck-03" || id === "stage-garbage-truck" ||
    id === "review-sprinter-2006" || id === "stage-tatra-815" || id === "stage-heavy-truck-02";
}
