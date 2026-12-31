import definitions from "../../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
// Physical dimensions/axles in the shared catalog are world metres. Authored
// mesh coordinates, wheel centers and all shader/part anchors stay source-local.
export function stagingModelScale(id: string) {
  const row = definitions.find(vehicle => vehicle.id === id);
  return row && "modelScale" in row && typeof row.modelScale === "number" ? row.modelScale : 1;
}
export function sourceHubHeight(worldCenterY: number, worldBodyOrigin: number, sourceScale: number) {
  return (worldCenterY + worldBodyOrigin) / sourceScale;
}
