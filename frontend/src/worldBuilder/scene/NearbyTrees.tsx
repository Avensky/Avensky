import { useMemo, useRef, useState, Suspense } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3, type Group } from "three";
import { assetAvailable } from "../../assets/runtimeAssets";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { SceneryVisual } from "../props/StagingSceneryMeshes";
import type { LayoutObject } from "../document/layoutDocument";
import { nearestTrees, treePalette, treeSeed } from "./treeDetail";

export function NearbyTrees({ items, broadleaf, ready }: {
  items: LayoutObject[]; broadleaf: boolean; ready: Map<number,Group>;
}) {
  const palette = useMemo(()=>treePalette(broadleaf,assetAvailable),[broadleaf]);
  const root = useRef<Group>(null);
  const [selection, setSelection] = useState({items, indices:[] as number[]});
  const selected = selection.items===items ? selection.indices : [];
  const eye = useMemo(()=>new Vector3(),[]);
  const last = useRef({eye:new Vector3(Infinity,0,0),items});
  useFrame(({camera})=>{
    if (!palette.length || !root.current) return;
    root.current.worldToLocal(camera.getWorldPosition(eye));
    if (last.current.items===items && last.current.eye.distanceToSquared(eye)<4) return;
    last.current.items=items;
    last.current.eye.copy(eye);
    const next = nearestTrees(items,eye,selected);
    if (next.length!==selected.length || next.some((i,j)=>selected[j]!==i)) setSelection({items,indices:next});
  });
  if (!palette.length) return null;
  return <group ref={root}>{selected.map(i=>{
    const item = items[i];
    if (!item) return null;
    const seed = treeSeed(item.id);
    const source = palette[seed%palette.length];
    return <AssetBoundary key={item.id} resetKey={source.url} fallback={null}>
      <Suspense fallback={null}>
        <group matrixAutoUpdate={false} ref={group=>{
          if (group) ready.set(i,group);
          else ready.delete(i);
        }}>
          <SceneryVisual {...source} phase={(seed%997)/997} live/>
        </group>
      </Suspense>
    </AssetBoundary>;
  })}</group>;
}
