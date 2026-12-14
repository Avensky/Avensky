import { memo } from "react";
import type { WorldLayout } from "../document/layoutDocument";
import { AmbiguousStreetAccessError, selectedStreetAccess } from "../generation/streetAccess";

/** Read-only entrance information for the selected street in Object Details. */
export const StreetDrivewayDetails = memo(function StreetDrivewayDetails(
  { doc, streetId }: { doc: WorldLayout; streetId: string },
) {
  let selection;
  try {
    selection = selectedStreetAccess(doc, streetId);
  } catch (error) {
    if (!(error instanceof AmbiguousStreetAccessError)) throw error;
    return <p className="le-muted">Multiple groups claim this driveway.</p>;
  }
  if (!selection) return null;
  const { driveway } = selection;
  const [x, y, z] = driveway.position;
  return <section aria-label="Driveway entrance" data-connection-id={driveway.id}>
    <h3>Driveway entrance</h3>
    <p className="le-muted">{driveway.width.toFixed(1)} m wide · Heading {driveway.yaw.toFixed(1)}°</p>
    <p className="le-muted">X {x.toFixed(2)} · Y {y.toFixed(2)} · Z {z.toFixed(2)} m</p>
  </section>;
});
