import { parseLayout } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { harborLoopMap, HARBOR_LOOP_ID } from "./harborLoop.ts";

export const STAGING_FLIGHT_TEMPLATE = "staging-flight-marina";
export const STAGING_FLIGHT_NAME = "Harbor Flight & Marina";

export function stagingFlightMap() {
  const map = harborLoopMap();
  const layout = parseLayout(map.authored_layout, HARBOR_LOOP_ID);
  const runway = {
    ...colliderBox("flight-test-runway", "runway", [1090, -13.5, -485], [68, 14, 506], "#485763"),
    name: "Flight test runway",
  };
  const markings = Array.from({ length: 15 }, (_, index) => ({
    ...colliderBox("flight-centerline-" + index, "road-marking",
      [runway.position[0], 0.507, runway.position[2] - 210 + index * 30],
      [0.7, 0.02, 13], "#f0f0d7", 0, false),
    name: "Runway centerline",
  }));
  const objects = layout.objects.map(object => object.id === "harbor-helipad"
    ? { ...object, name: "Helicopter launch pad" } : object);
  return {
    ...map,
    authored_layout: parseLayout({ ...layout, title: STAGING_FLIGHT_NAME,
      objects: [...objects, runway, ...markings] }, HARBOR_LOOP_ID),
  };
}
