import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Object3D } from "three";
import { useShallow } from "zustand/react/shallow";
import { AssetBoundary } from "../components/debugger/AssetBoundary";
import { useCommittedResource } from "../game/characters/useCommittedResource";
import { useUIStore } from "../store/menus/uiStore";
import { useMotionView } from "../store/session/networkViews";
import { snapshotEntity } from "../store/session/networkStore";
import { useHeroLoadouts, type HeroAppearance } from "./cosmetics/heroLoadouts";
import { normalizeAe86Parts } from "./cosmetics/ae86Parts";
import { ae86Donors, ae86Installed, ae86Edition, ae86Preset, useAe86Status } from "./ae86Installed";
import { loadAe86Parts, heroPaint } from "./loadAe86Parts";
import type { Ae86Lighting } from "./tools/ae86Lighting";
import { assembleAe86Parts } from "./tools/ae86Parts";

type Road = { lighting: Ae86Lighting; body: RefObject<Object3D | null>; entityId?: string; setup?: boolean };
type Props = { lighting?: Ae86Lighting; style?: Partial<HeroAppearance>; studio?: boolean; stock?: Object3D; road?: Road };
type Sources = Awaited<ReturnType<typeof loadAe86Parts>>;

export function DrivingAe86Parts(road: Road) {
  const local = useMotionView(s => s.playerId);
  const changing = useUIStore(s => s.overlay === "vehicle_select");
  const preview = useHeroLoadouts(s => s.loadouts.ae86);
  const saved = useMotionView(useShallow(s => {
    const car = snapshotEntity(s.snapshot, road.entityId ?? s.playerId);
    const edition = ae86Edition(car?.vehicle_id);
    if (edition) return { ae86_parts:ae86Preset(edition.preset) };
    const a = car?.appearance;
    if (!a) return undefined;
    return { ae86_parts:normalizeAe86Parts(a.ae86_parts), body:a.body, skin:a.skin, spoilerColor:a.spoilerColor,
      finish:a.finish, metallic:a.metallic };
  }));
  const own = !road.entityId || local === road.entityId;
  return <Ae86Exterior road={road} lighting={road.lighting} style={own && (changing || road.setup) ? preview : saved}/>;
}

export function Ae86Exterior(props: Props) {
  const mask = ae86Donors(props.style?.ae86_parts);
  if (!ae86Installed || !mask) return null;
  return <AssetBoundary key={mask} fallback={null} onError={() => {
    if (props.studio) useAe86Status.setState(-1);
  }}>
    <Requested {...props} mask={mask}/>
  </AssetBoundary>;
}

function Requested(props: Props & { mask: number }) {
  const [sources, setSources] = useState<Sources>();
  const {studio,style} = props;
  const parts = useRef(style?.ae86_parts);
  // Keyed by donor mask. Changing one slot in a loaded pack only flips
  // visibility. A late response for a discarded combination cannot mount.
  useEffect(() => {
    let active = true;
    loadAe86Parts(parts.current).then(value => {
      if (active) setSources(value);
    }, () => { if (active && studio) useAe86Status.setState(-1); });
    return () => { active = false; if (studio) useAe86Status.setState(0); };
  }, [studio]);
  return sources ? <Mounted {...props} sources={sources}/> : null;
}

function followBody(root: Object3D, body: Object3D) {
  root.position.copy(body.position);
  root.quaternion.copy(body.quaternion);
  root.scale.copy(body.scale);
  root.visible = body.visible;
}

function Mounted({sources, lighting, stock, studio, style, road, mask}: Props & { sources: Sources; mask: number }) {
  const create = useCallback(() => assembleAe86Parts(sources), [sources]);
  const rig = useCommittedResource(create);
  const invalidate = useThree(s => s.invalidate);
  const previous = useRef(-1);
  useLayoutEffect(() => {
    if (!rig) return;
    rig.choose(style ?? {}, 0, stock && heroPaint(stock));
    previous.current = -1;
    invalidate();
    if (studio) useAe86Status.setState(mask);
  }, [rig, stock, studio, style, mask, invalidate]);
  const mesaFogs = style?.ae86_parts?.fogs === "mesa";
  useLayoutEffect(() => {
    if (mesaFogs && rig?.setFogPower) return lighting?.mountFogs(rig.setFogPower);
  }, [lighting, mesaFogs, rig]);
  useFrame(() => {
    if (!rig) return;
    const body = road?.body.current;
    if (body) followBody(rig.root, body);
    if (!road && previous.current === 0) return;
    const state = useMotionView.getState();
    const damage = road && !road.setup
      ? snapshotEntity(state.snapshot, road.entityId ?? state.playerId)?.health?.road_parts ?? 0 : 0;
    if (previous.current !== damage) {
      const root = body ?? stock;
      rig.choose(style ?? {}, damage, root && heroPaint(root));
      previous.current = damage;
    }
  });
  return rig ? <primitive object={rig.root} dispose={null}/> : null;
}
