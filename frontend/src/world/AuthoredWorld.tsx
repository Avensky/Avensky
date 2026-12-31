import { usesCityDetail } from "./cityWorlds";
import { ThreeCityStream } from "./ThreeCityStream";
import {HarborDebris} from './props/HarborDebris';
import { useMotionView } from "../store/session/networkViews";
import {useMemo, useSyncExternalStore} from "react";
import type {StrandTrial} from "../worldBuilder/document/strandWindow";

import { LayoutInstances } from "../worldBuilder/scene/LayoutMeshes";
import type { WorldLayout } from "../worldBuilder/document/layoutDocument";
import type { MapSnapshot, RenderMode } from "../store/world/worldStore";
import { RegionalWorldStream } from "./RegionalWorldStream";
import { destroyedAssetKey } from "./destroyedAssets";

import {tileDamage} from "../worldBuilder/fences/railRuns";
import {fittedLayout} from "./fittedLayout";
import parkingSigns from "../../../avenlab-server/src/assets/harbor-parking-signs.json" with { type: "json" };

const parkingSignIds = new Set(parkingSigns.map(sign => sign.id));

// The server snapshot owns installed content. Browser drafts never enter here.
type AuthoredWorldProps = {
  layout: WorldLayout;
  tileX: number;
  tileZ: number;
  mode: RenderMode | "hidden";
  cell: [number, number];
  surface: number;
  regionalMap?: MapSnapshot;
};

// The clean measured map is deliberately not part of the former regional
// scenery/skyline generators. Render its complete authoritative mesh directly.
function cleanStrand(layout: WorldLayout) {
  if (layout.map_id !== "binational_practice") return false;
  if (layout.objects.some(o => o.id.startsWith("silver-strand-1to1-pilot-terrain-"))) return true;
  if (layout.base === "replace" && layout.ground === false && layout.repeat === false &&
      layout.objects.length === 511 &&
      layout.objects.filter(o => o.terrain && !o.solid && /^ss1-live-E\d{6}-N\d{7}$/.test(o.id)).length === 351 &&
      layout.objects.filter(o => o.piece === "wall" && o.solid && o.id.startsWith("ss1-live-boundary-")).length === 160) return true;
  return layout.base === "replace" && layout.ground === false && layout.repeat === false &&
    layout.objects.length === 29 &&
    layout.objects.filter(o => o.terrain && /^ss1-offroad-E\d{6}-N\d{7}$/.test(o.id)).length === 25 &&
    layout.objects.filter(o => o.piece === "wall" && /^ss1-offroad-edge-(east|west|north|south)$/.test(o.id)).length === 4;
}

export function AuthoredWorld(props: AuthoredWorldProps) {
  const layout = fittedLayout(props.layout);
  if (props.regionalMap?.regional_manifest) return (
    <RegionalWorldStream map={props.regionalMap} layout={layout} visible={props.mode !== "hidden"}>
      {resident => <WorldObjects {...props} layout={resident}/>}
    </RegionalWorldStream>
  );
  if (!cleanStrand(layout) && usesCityDetail(layout.map_id)) return (
    <ThreeCityStream layout={layout} showSkyline={props.mode === "glb"}>
      {visible => <WorldObjects {...props} layout={visible}/>}
    </ThreeCityStream>
  );
  return <WorldObjects {...props} layout={layout}/>;
}

function WorldObjects({layout,tileX,tileZ,mode,cell,surface}: AuthoredWorldProps) {
  // The default Harbor city view uses collision geometry. Curb paint is
  // non-solid, and a hydrant's collision box cannot identify a no-parking zone.
  const signs = useMemo(() => layout.map_id === "harbor_loop"
    ? layout.objects.filter(object => parkingSignIds.has(object.id)) : [], [layout]);
  const collisionObjects = useMemo(() => signs.length
    ? layout.objects.filter(object => !parkingSignIds.has(object.id)) : layout.objects, [layout, signs]);
  // Streamed land uses deliberately non-solid visual tiles. Its physics
  // meshes are resident server-side and are not part of the authored props.
  const streamedStrand = cleanStrand(layout) && layout.objects.length === 511;
  const collisionOnly = !streamedStrand && (mode === "collider" || mode === "geometry");
  const keys=useMotionView(s=>destroyedAssetKey(s.snapshot?.asset_health));
  const destroyed=tileDamage(keys,layout.repeat!==false,tileX,tileZ);
  const hiddenIds=useMemo(()=>new Set(destroyed ? destroyed.split("|") : []),[destroyed]);
  if (mode === "hidden") return null;
  return (
    <group name="authored-world">
      {layout.base === "replace" &&
        layout.ground !== false &&
        mode !== "collider" && (
          <mesh position={[0, surface - 0.25, 0]}>
            <boxGeometry args={[cell[0], 0.5, cell[1]]} />
            <meshStandardMaterial color="#142d40" roughness={1} />
          </mesh>
        )}
      <HarborDebris layout={layout} destroyed={destroyed}/>
      <LayoutInstances live limitCityScenery={!cleanStrand(layout) && usesCityDetail(layout.map_id)}
        tilePrefix={layout.repeat !== false ? `${tileX},${tileZ}/` : ""}
        objects={collisionOnly ? collisionObjects : layout.objects}
        hiddenIds={hiddenIds}
        wireframe={mode === "collider"}
        collisionOnly={collisionOnly}
      />
      {collisionOnly && signs.length > 0 && <LayoutInstances live objects={signs} hiddenIds={hiddenIds}/>}
      {mode === "hybrid" && (
        <LayoutInstances live objects={collisionObjects} hiddenIds={hiddenIds} wireframe collisionOnly />
      )}
    </group>
  );
}

// Dedicated land-only trial root. A session owner must replace AuthoredWorld
// with this root, never layer both. No URL, editor or object-name opt-in.
// React commit alone does not prove GPU readiness or grant movement.
export function StrandTrialWorld({trial}: {trial: StrandTrial}) {
  const view = useSyncExternalStore(trial.subscribe, trial.snapshot);
  const objects = useMemo(() => view ? [...view.objects] : [], [view]);
  if (!view) return null;
  return <group name="strand-trial" userData={{revision:view.revision, epoch:view.epoch}}>
    <LayoutInstances objects={objects} />
  </group>;
}
