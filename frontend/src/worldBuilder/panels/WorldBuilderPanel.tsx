import { useBuilderStore } from "../state/builderStore";
import { useWorldProjectStore } from "../state/worldProjectStore";
import { CollisionBuilderPanel } from "./CollisionBuilderPanel";
import { VehicleEditorPanel } from "../vehicleEditor/VehicleEditorPanel";
import { LayeredWorldEditor } from "./LayeredWorldEditor";
import type { StreetReviewHandoff } from "./SectorStreetReview";
import { WorldProjectsPanel } from "./WorldProjectsPanel";

export function WorldBuilderPanel({ planOnly = false, modelReference = true, streetAcceptance }: {
  planOnly?: boolean;
  modelReference?: boolean;
  streetAcceptance?: StreetReviewHandoff;
}) {
  const workspace = useBuilderStore(s => s.workspace);
  const view = useWorldProjectStore(s => s.view);
  if (view === "projects") return <WorldProjectsPanel/>;
  if (workspace === "vehicle") return <VehicleEditorPanel/>;
  if (workspace === "colliders") return <CollisionBuilderPanel planOnly={planOnly || !modelReference}/>;
  return <LayeredWorldEditor planOnly={planOnly} modelReference={modelReference} streetAcceptance={streetAcceptance}/>;
}
