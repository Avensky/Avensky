import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, MathUtils, Skeleton } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { useAssetGLTF } from "../assets/useAssetGLTF";
import { AssetBoundary } from "../components/debugger/AssetBoundary";
import { VILLAGER_ID } from "../game/characters/characterCatalog";
import { shareCharacterSkeletons } from "../game/characters/characterSkeletons";
import { useHubStore } from "../game/hub/hubStore";
import { useHubAvatarLook } from "../game/hub/useHubAvatarLook";
import { useMotionView } from "../store/session/networkViews";
import { occupiesElectra } from "./electraSeat";
import { electraRiders } from "./electraFleet";
import { bindKickstand } from "./tools/electraKickstand";
import { bindElectraRider } from "./tools/electraRider";

function MountedRider({ id, forkDegrees }: { id: string; forkDegrees: () => number }) {
  const { look } = useHubAvatarLook(id);
  const url = look.character.id === VILLAGER_ID ? electraRiders.vesper : electraRiders.dorian;
  return <AssetBoundary resetKey={url} fallback={null} onError={() => useAssetGLTF.clear(url)}>
    <Suspense fallback={null}><RiderModel url={url} forkDegrees={forkDegrees} /></Suspense>
  </AssetBoundary>;
}

function RiderModel({ url, forkDegrees }: { url: string; forkDegrees: () => number }) {
  const { scene } = useAssetGLTF(url, "/draco/");
  const { actor, update, palettes } = useMemo(() => {
    const actor = clone(scene);
    const update = bindElectraRider(actor);
    const palettes = new Set<Skeleton>();
    shareCharacterSkeletons([actor], palettes);
    return { actor, update, palettes };
  }, [scene]);
  useEffect(() => () => { for (const palette of palettes) palette.dispose(); }, [palettes]);
  useFrame(() => update(forkDegrees()));
  return <primitive object={actor} dispose={null} />;
}

export function ElectraGlidePresentation({ id, model, forkDegrees }: {
  id: string; model: Group; forkDegrees: () => number;
}) {
  const onFoot = useHubStore(s => !!s.actors[id]);
  const occupied = useMotionView(s => occupiesElectra(id, s.playerId, onFoot, s.snapshot?.entities));
  const moving = useMotionView(s => Math.abs(s.snapshot?.entities.find(entity => entity.id === id)?.speed ?? 0) > .15);
  const parked = !occupied && !moving;
  const stand = useMemo(() => bindKickstand(model), [model]);
  const mount = useRef<Group>(null);
  // Deploy upright before resting on the shoe. Reverse the sequence on pickup.
  const phase = useRef(parked ? 2 : 0);
  useFrame((_, dt) => {
    if (!stand || !mount.current) return;
    const step = Math.min(dt, .1) * 3;
    phase.current = moving ? 0 : MathUtils.clamp(phase.current + (parked ? step : -step), 0, 2);
    stand.setProgress(Math.min(1, phase.current));
    const rest = MathUtils.smoothstep(phase.current, 1, 2);
    mount.current.rotation.set(stand.parked.pitchRad * rest, 0, stand.parked.rollRad * rest);
    mount.current.position.y = stand.parked.heightM * rest;
  });
  return <group ref={mount}>
    <primitive object={model} />
    {occupied && <MountedRider id={id} forkDegrees={forkDegrees} />}
  </group>;
}
