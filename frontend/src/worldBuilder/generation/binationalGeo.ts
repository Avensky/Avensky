import frame from "./binationalFrame.json" with {type:"json"};
import survey from "./binationalSurvey.json" with {type:"json"};
import { geographicFrame } from "./geographicFrame.ts";
import { surveyTerrain } from "./surveyTerrain.ts";

export const region = geographicFrame(frame);
export const { geoGrid, ground, waterAt, landCoverAt } = surveyTerrain(survey, region.bounds, region.elevationScale);
