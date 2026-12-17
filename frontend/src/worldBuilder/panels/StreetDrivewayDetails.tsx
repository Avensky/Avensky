import { memo } from "react";
import type { WorldLayout } from "../document/layoutDocument";
import { AmbiguousStreetAccessError } from "../generation/streetAccess";
import { selectedRoadAccess } from "../generation/selectedRoadAccess";

/** The saved socket selected in Connect, Review or Object Details. */
export const StreetDrivewayDetails = memo(function StreetDrivewayDetails(
  { doc, streetId }: { doc: WorldLayout; streetId: string },
) {
  let selection;
  try {
    selection = selectedRoadAccess(doc, streetId);
  } catch (error) {
    if (!(error instanceof AmbiguousStreetAccessError)) throw error;
    return <p className="le-muted">Multiple groups claim this driveway.</p>;
  }
  if (!selection) return null;
  const connection = "approaches" in selection
    ? selection.approaches.find(approach => approach.objectId === streetId)
    : selection.driveway;
  if (!connection) return null;
  const title = connection.kind === "street"
    ? ("junction" in selection && selection.junction === "cul-de-sac" ? "Dead-end street approach" : "Roundabout approach")
    : "Driveway entrance";
  const [x, y, z] = connection.position;
  return <section aria-label={title} data-connection-id={connection.id}>
    <h3>{title}</h3>
    <p className="le-muted">{connection.width.toFixed(1)} m wide · Heading {connection.yaw.toFixed(1)}°</p>
    <p className="le-muted">X {x.toFixed(2)} · Y {y.toFixed(2)} · Z {z.toFixed(2)} m</p>
  </section>;
});
