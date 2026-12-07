// Keep the generated triangle arrays out of the TypeScript program. The
// declaration describes the catalog and the survey checks validate its data.
import fit from "../../../../avenlab-server/src/assets/models/times-square.json" with { type: "json" };

export const timesSquareFit = fit;
export const fittedCityModels = new Map(timesSquareFit.assets.map(asset => [asset.id, asset]));
export const fittedCityBuildings = new Map(timesSquareFit.buildings.map(building => [building.id, building]));
