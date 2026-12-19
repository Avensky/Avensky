import { SouthBayFleet } from "./BayVesselTraffic";
import { bayVoyage } from "./southBayFleet";
import { usesCityDetail } from "./cityWorlds";
import { ThreeCityStream } from "./ThreeCityStream";
import {StormFixtures} from "./props/StormFixtures";
import {HarborDebris} from './props/HarborDebris';
import { useMotionView } from "../store/session/networkViews";
import {useMemo} from "react";

import { LayoutInstances } from "../worldBuilder/scene/LayoutMeshes";
import type { LayoutObject, WorldLayout } from "../worldBuilder/document/layoutDocument";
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

export function AuthoredWorld(props: AuthoredWorldProps) {
  const layout = fittedLayout(props.layout);
  const fleet = useMemo(() => layout.map_id === "binational_practice" && layout.repeat === false
    ? layout.objects.filter(object => bayVoyage(object)) : [], [layout]);
  if (props.regionalMap?.regional_manifest) return (
    <RegionalWorldStream map={props.regionalMap} layout={layout} visible={props.mode !== "hidden"}>
      {resident => <WorldObjects {...props} fleet={fleet} layout={resident}/>}
    </RegionalWorldStream>
  );
  if (usesCityDetail(layout.map_id)) return (
    <ThreeCityStream layout={layout} showSkyline={props.mode === "glb"}>
      {visible => <WorldObjects {...props} fleet={fleet} layout={visible}/>}
    </ThreeCityStream>
  );
  return <WorldObjects {...props} fleet={fleet} layout={layout}/>;
}

function WorldObjects({layout,tileX,tileZ,mode,cell,surface,fleet}:
    AuthoredWorldProps & {fleet:LayoutObject[]}) {
  // The installed hulls are represented once. A vessel can cross out of its
  // berth sector while its server body continues around the bay.
  const objects=useMemo(()=>fleet.length ? layout.objects.filter(o=>!bayVoyage(o)) : layout.objects,[layout,fleet]);
  // The default Harbor city view uses collision geometry. Curb paint is
  // non-solid, and a hydrant's collision box cannot identify a no-parking zone.
  const signs = useMemo(() => layout.map_id === "harbor_loop"
    ? layout.objects.filter(object => parkingSignIds.has(object.id)) : [], [layout]);
  const collisionObjects = useMemo(() => signs.length
    ? objects.filter(object => !parkingSignIds.has(object.id)) : objects, [objects, signs]);
  const collisionOnly = mode === "collider" || mode === "geometry";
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
      {fleet.length>0 && <SouthBayFleet objects={fleet} mode={mode}/>}
      <HarborDebris layout={layout} destroyed={destroyed}/>
      {layout.map_id==="binational_practice" && layout.repeat===false && tileX===0 && tileZ===0 &&
        <StormFixtures layout={layout} collisionOnly={collisionOnly}/> }
      <LayoutInstances live limitCityScenery={usesCityDetail(layout.map_id)}
        tilePrefix={layout.repeat !== false ? `${tileX},${tileZ}/` : ""}
        objects={collisionOnly ? collisionObjects : objects}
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
