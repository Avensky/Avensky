import { memo } from "react";
import type { WorldLayout } from "../document/layoutDocument";
import { AmbiguousStreetAccessError } from "../generation/streetAccess";
import { selectedRoadAccess } from "../generation/selectedRoadAccess";

function connectionTitle(connection: { id: string; kind: string }) {
  const end = connection.id.endsWith(":start") ? "start" : "end";
  return connection.kind === "street" ? `Street ${end}`
    : connection.kind === "driveway" ? "Driveway entrance" : `Service alley ${end}`;
}

/** The saved socket selected in Connect, Review or Object Details. */
export const StreetDrivewayDetails = memo(function StreetDrivewayDetails(
  { doc, streetId }: { doc: WorldLayout; streetId: string },
) {
  let selection;
  try {
    selection = selectedRoadAccess(doc, streetId);
  } catch (error) {
    if (!(error instanceof AmbiguousStreetAccessError)) throw error;
    return <p className="le-muted">Multiple groups claim this saved road connection.</p>;
  }
  if (!selection) return null;
  const connection = "approaches" in selection
    ? selection.approaches.find(approach => approach.objectId === streetId)
    : selection.selectedConnection;
  if (!connection) return null;
  const title = connection.kind === "street"
    ? ("junction" in selection && selection.junction === "cul-de-sac" ? "Dead-end street approach" : "Roundabout approach")
    : connection.kind === "driveway" ? "Driveway entrance" : "Service alley connection";
  const [x, y, z] = connection.position;
  const otherConnections = "connections" in selection
    ? selection.connections.filter(candidate => candidate.id !== connection.id)
    : [];
  return <>
    <section aria-label={title} data-connection-id={connection.id}>
      <h3>{title}</h3>
      <p className="le-muted">{connection.width.toFixed(1)} m wide · Heading {connection.yaw.toFixed(1)}°</p>
      <p className="le-muted">X {x.toFixed(2)} · Y {y.toFixed(2)} · Z {z.toFixed(2)} m</p>
    </section>
    {otherConnections.length > 0 && <section aria-label="Other saved street connections">
      <h3>Other saved connections</h3>
      <ul className="le-detail-list">
        {otherConnections.map(saved => <li key={saved.id} data-connection-id={saved.id}>
          <strong>{connectionTitle(saved)}</strong>
          <span className="le-muted">{saved.width.toFixed(1)} m · {saved.yaw.toFixed(1)}°</span>
        </li>)}
      </ul>
    </section>}
  </>;
});
