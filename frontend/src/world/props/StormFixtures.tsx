import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { DoubleSide, Object3D, Quaternion, Vector3, type Group, type InstancedMesh } from "three";
import { useNetworkStore } from "../../store/session/networkStore";
import { useMotionView } from "../../store/session/networkViews";
import { useWorldStore } from "../../store/world/worldStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import type { LayoutObject, WorldLayout } from "../../worldBuilder/document/layoutDocument";
import { PieceModel } from "../../worldBuilder/scene/LayoutMeshes";

// Only identities go through React. Pose changes sample the network store
// directly. A returning sector starts at its current pose without replay.
export function StormFixtures({layout, collisionOnly}: { layout: WorldLayout; collisionOnly: boolean }) {
  const revision = useWorldStore(s => s.map?.map_revision);
  const key = useMotionView(s => {
    const view = s.snapshot?.storm_debris;
    if (!view || !s.connected || view.world_id !== s.room_id || view.map_revision !== revision) return "";
    return view.pieces.map(o => o.id).join("|");
  });
  const items = useMemo(() => {
    if (!key) return [];
    const ids = new Set(key.split("|"));
    return layout.objects.filter(o => ids.has(o.id));
  }, [layout, key]);
  if (!items.length) return null;
  return <group name="Logan Court wind damage">
    {items.map(item => <Loose key={item.id} item={item} collisionOnly={collisionOnly}/>)}
    {!collisionOnly && <Paper/>}
  </group>;
}

function Loose({item,collisionOnly}: {item:LayoutObject;collisionOnly:boolean}) {
  const root = useRef<Group>(null);
  const scratch = useMemo(() => ({p:new Vector3(), q:new Quaternion()}), []);
  useFrame((_,dt) => {
    const g = root.current;
    if (!g) return;
    const view = useNetworkStore.getState().snapshot?.storm_debris;
    const piece = view?.pieces.find(p => p.id === item.id);
    if (!piece) { g.visible=false; return; }
    const weight = !g.visible || piece.stage !== "airborne" ? 1 : 1 - Math.exp(-32*dt);
    g.position.lerp(scratch.p.fromArray(piece.center), weight);
    g.quaternion.slerp(scratch.q.fromArray(piece.rotation), weight);
    g.visible=true;
  });
  return <group ref={root} visible={false}>
    <group position-y={-item.size[1]/2} scale={item.size}>
      <PieceModel item={item} collisionOnly={collisionOnly}/>
    </group>
  </group>;
}

// A single visual batch follows torn bags. Paper cannot block traffic or
// become collectible. The mail pouch identity remains on the server.
function Paper() {
  const batch = useRef<InstancedMesh>(null);
  const card = useMemo(() => new Object3D(), []);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  useFrame(({camera}) => {
    const mesh = batch.current;
    if (!mesh) return;
    const snap = useNetworkStore.getState().snapshot;
    const t = snap?.simulation_time_s ?? 0;
    mesh.count = 0;
    if (reduced || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    for (const p of snap?.storm_debris?.pieces ?? []) {
      if (!p.id.includes("-bag-") || p.stage !== "airborne") continue;
      const [x,y,z] = p.center;
      if (Math.hypot(x-camera.position.x,z-camera.position.z)>120) continue;
      for (let i=0; i<8 && mesh.count<24; i++) {
        const a = t*(2.5+i*.09)+i*2.4;
        card.position.set(x+Math.cos(a)*1.15,y+.7+Math.sin(a*1.6)*.65,z+Math.sin(a)*1.55);
        card.rotation.set(a*2, i+a, .4*Math.cos(a));
        card.updateMatrix();
        mesh.setMatrixAt(mesh.count++,card.matrix);
      }
    }
    if (mesh.count) mesh.instanceMatrix.needsUpdate=true;
  });
  return <instancedMesh ref={batch} args={[undefined,undefined,24]} frustumCulled={false} raycast={()=>{}}>
    <planeGeometry args={[.16,.23]}/><meshStandardMaterial side={DoubleSide} color="#dfd7bd"/>
  </instancedMesh>;
}
