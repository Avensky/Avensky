import { registeredMarinaMoorings } from "../../vehicles/marinaCollection.ts";
import { parseLayout } from "../document/layoutDocument.ts";
import { harborLoopMap, HARBOR_LOOP_ID } from "./harborLoop.ts";
import fragment from "../../../../avenlab-server/src/assets/staging-marina-layout.json" with { type: "json" };

export const STAGING_FLIGHT_TEMPLATE = "staging-flight-marina";
export const STAGING_FLIGHT_NAME = fragment.name;

export function stagingFlightMap() {
  const map = harborLoopMap();
  const layout = parseLayout(map.authored_layout, HARBOR_LOOP_ID);
  const objects = layout.objects.map(object => object.id === "harbor-helipad"
    ? { ...object, name: fragment.helipadLabel } : object);
  return {
    ...map,
    authored_layout: parseLayout({ ...layout, title: STAGING_FLIGHT_NAME,
      objects: [...objects, ...fragment.objects, ...fragment.mooredObjects, ...registeredMarinaMoorings] }, HARBOR_LOOP_ID),
  };
}
