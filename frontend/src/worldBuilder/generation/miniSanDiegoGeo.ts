import survey from "./miniSanDiegoSurvey.json" with { type: "json" };

import { elevationScale, geoBounds } from "./miniSanDiegoProjection.ts";
export { elevationScale, geo, geoBounds } from "./miniSanDiegoProjection.ts";

import { surveyTerrain } from "./surveyTerrain.ts";
export { unpackWorldCover } from "./surveyTerrain.ts";
export const { geoGrid, ground, waterAt, landCoverAt } = surveyTerrain(survey, geoBounds, elevationScale);
