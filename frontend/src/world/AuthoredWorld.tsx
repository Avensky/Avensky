import {withHighwayLamps} from "../worldBuilder/generation/highwayLamps";
import {HarborDebris} from './props/HarborDebris';
import { useMotionView } from "../store/session/networkViews";
import {useMemo} from "react";

import { LayoutInstances } from "../worldBuilder/scene/LayoutMeshes";
import type { WorldLayout } from "../worldBuilder/document/layoutDocument";
import type { RenderMode } from "../store/world/worldStore";
import { destroyedAssetKey } from "./destroyedAssets";

import {railObjects,tileDamage} from "../worldBuilder/fences/railRuns";
const fitted=new WeakMap<WorldLayout,WorldLayout>();
function fit(layout:WorldLayout){
  const existing=fitted.get(layout);
  if(existing)return existing;
  const result={...layout,objects:withHighwayLamps(railObjects(layout.objects))};
  fitted.set(layout,result);
  return result;
}

// The server snapshot owns installed content. Browser drafts never enter here.
export function AuthoredWorld({
  layout:source, tileX, tileZ,
  mode,
  cell,
  surface,
}: {
  layout: WorldLayout; tileX:number; tileZ:number;
  mode: RenderMode | "hidden";
  cell: [number, number];
  surface: number;
}) {
  const layout=fit(source);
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
      <LayoutInstances live
        tilePrefix={layout.repeat !== false ? `${tileX},${tileZ}/` : ""}
        objects={layout.objects}
        hiddenIds={hiddenIds}
        wireframe={mode === "collider"}
        collisionOnly={mode === "collider" || mode === "geometry"}
      />
      {mode === "hybrid" && (
        <LayoutInstances live objects={layout.objects} hiddenIds={hiddenIds} wireframe collisionOnly />
      )}
    </group>
  );
}
