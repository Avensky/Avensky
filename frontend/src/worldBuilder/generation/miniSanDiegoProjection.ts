import frame from "./miniSanDiegoFrame.json" with { type: "json" };
import { geographicFrame } from "./geographicFrame.ts";

export const { project: geo, bounds: geoBounds, elevationScale } = geographicFrame(frame);
