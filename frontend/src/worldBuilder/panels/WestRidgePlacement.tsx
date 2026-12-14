import { useState } from "react";
import { hasDrivingSurface } from "../../navigation/lanes/drivingLanes";
import { WorldButton } from "../components/WorldEditorChrome";
import { footprint, type LayoutObject, type WorldLayout } from "../document/layoutDocument";
import { scopeBounds, scopeObjects } from "../document/layoutScopes";
import { previewWestRidge, westRidgeId } from "../generation/westRidge";
import { layoutAction, useLayoutStore } from "../state/layoutStore";

function RidgeFootprint({ base, proposed }: { base: WorldLayout; proposed: WorldLayout }) {
  const bounds = scopeBounds(proposed, westRidgeId);
  if (!bounds) return null;
  const added = scopeObjects(proposed, westRidgeId, { recursive: true });
  const width = bounds.max[0] - bounds.min[0], depth = bounds.max[2] - bounds.min[2];
  const margin = 32;
  const polygon = (item: LayoutObject, fill: string) =>
    <polygon key={item.id} points={footprint(item).map(p => p.join(",")).join(" ")} fill={fill}>
      <title>{item.name}</title>
    </polygon>;
  return <div className="ww-road-plan">
    <svg role="img" aria-label="West Ridge footprint and connections to the saved waterfront"
      viewBox={[bounds.min[0] - margin, bounds.min[2] - margin, width + 2 * margin, depth + 2 * margin].join(" ")}>
      {added.filter(item => item.terrain).map(item => polygon(item, item.color))}
      {base.objects.filter(hasDrivingSurface).map(item => polygon(item, "#c4d4da"))}
      {added.filter(item => !item.terrain).map(item => polygon(item, hasDrivingSurface(item) ? "#f8bd66" : item.color))}
    </svg>
    <p className="ww-note">{Math.ceil(width)} × {Math.ceil(depth)} m · North up · New roads in gold</p>
  </div>;
}

export function WestRidgePlacement({ base, enter, cancel }: {
  base: WorldLayout;
  enter: (id: string) => void;
  cancel: () => void;
}) {
  const [review, setReview] = useState(() => ({ base, result: previewWestRidge(base) }));
  if (review.base !== base) return <div className="ww-route">
    <p role="status">The waterfront changed after this preview.</p>
    <WorldButton onPress={() => setReview({ base, result: previewWestRidge(base) })}>Review updated layout</WorldButton>
    <WorldButton onPress={cancel}>Cancel</WorldButton>
  </div>;
  const result = review.result;
  if (!result.ok) return <div className="ww-route">
    <p role="alert">{result.reason}</p>
    <WorldButton onPress={cancel}>Back to Generate</WorldButton>
  </div>;
  const apply = () => {
    const state = useLayoutStore.getState();
    if (state.doc !== review.base) return;
    if (layoutAction(() => state.commit(result.layout, "Added West Ridge Library Square. Undo removes this addition.")))
      enter(westRidgeId);
  };
  return <div className="ww-route">
    <p className="ww-note">Extend {base.title} north from Harbor Drive and Pacific Highway.</p>
    <RidgeFootprint base={base} proposed={result.layout}/>
    <div className="ww-route-summary"><strong>{result.objectCount} new pieces</strong></div>
    <p className="ww-note">The library, bookstore, laundromat and two storefronts share a pedestrian courtyard.</p>
    <p className="ww-note">Approach roads · {result.connectorNames.join(" and ")}</p>
    <div className="ww-card-grid">
      <WorldButton onPress={cancel}>Cancel</WorldButton>
      <WorldButton className="ww-primary" onPress={apply}>Add West Ridge Library Square</WorldButton>
    </div>
    <p className="ww-note">Undo removes the square and its approaches together. Save keeps the addition in this project.</p>
  </div>;
}
