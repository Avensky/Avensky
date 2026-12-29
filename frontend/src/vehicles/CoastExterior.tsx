import { Suspense, useLayoutEffect, useMemo, type RefObject } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MathUtils, Quaternion, Vector3, type Group, type Object3D } from "three";
import { useShallow } from "zustand/react/shallow";
import { assetUrl } from "../assets/runtimeAssets";
import { AssetBoundary } from "../components/debugger/AssetBoundary";
import { useGameStore } from "../store/presentation/gameStore";
import { useUIStore } from "../store/menus/uiStore";
import { useMotionView } from "../store/session/networkViews";
import { snapshotEntity } from "../store/session/networkStore";
import { useHeroLoadouts } from "./cosmetics/heroLoadouts";
import { useWindowTint } from "./cosmetics/useWindowTint";
import { coastCore, coastPanels, coastInstalled, useCoastError, useCoastReady } from "./coastInstalled";
import { assembleCoast, coastVariant, type CoastStyle } from "./tools/coastBody";
import type { VehiclePartHinge } from "../game/preview/vehiclePartRig";

type Carrier = { carrier: Group; spin: Group; radius: number };
type Source = {
  stock: Object3D;
  floor?: number;
  hinges?: readonly VehiclePartHinge[];
  garage?: boolean;
  studio?: boolean;
  inside?: () => boolean;
  body?: RefObject<Group | null>;
  wheels?: readonly (Carrier | undefined | null)[];
  entityId?: string;
  setup?: boolean;
};
type Props = Source & { style?: CoastStyle };

export function CoastExterior(props: Props) {
  const variant = coastVariant(props.style);
  if (!variant || !coastInstalled) return null;
  return <AssetBoundary fallback={null} resetKey={String(variant)} onError={() => {
    if (props.studio) { useCoastReady.setState(false); useCoastError.setState(true); }
  }}>
    <Suspense fallback={null}><Mounted {...props} variant={variant}/></Suspense>
  </AssetBoundary>;
}

export function DrivingCoast(props: Source) {
  const local = useMotionView(s => s.playerId);
  const own = !props.entityId || local === props.entityId;
  const changing = useUIStore(s => s.overlay === "vehicle_select");
  const preview = useHeroLoadouts(s => s.loadouts.brz);
  const saved = useMotionView(useShallow(s => {
    const a = snapshotEntity(s.snapshot, props.entityId ?? s.playerId)?.appearance;
    if (!a) return undefined;
    return { coast_base:a.coast_base, coast_kit:a.coast_kit, body:a.body, finish:a.finish,
      metallic:a.metallic, rimColor:a.rimColor };
  }));
  return <CoastExterior {...props} style={own && (changing || props.setup) ? preview : saved}/>;
}

function Mounted(props: Props & { variant:number }) {
  const { stock, studio, wheels, entityId, style, variant } = props;
  const [core, panels] = useLoader(GLTFLoader, [assetUrl(coastCore), assetUrl(coastPanels)]);
  const rig = useMemo(() => assembleCoast(core.scene, panels.scene), [core, panels]);
  const invalidate = useThree(s => s.invalidate);
  const local = useMotionView(s => s.playerId);
  const own = !entityId || entityId === local;
  const {tone} = useWindowTint(own ? "brz" : undefined);
  const data = useMemo(() => ({ inverse:new Quaternion(), rotation:new Quaternion(), point:new Vector3() }), []);
  useLayoutEffect(() => () => { rig.dispose(); }, [rig]);
  useLayoutEffect(() => {
    rig.paint(style ?? {}, tone);
    rig.choose(variant, 0);
    invalidate();
  }, [rig, style, tone, variant, invalidate]);
  useLayoutEffect(() => {
    if (!studio) return;
    useCoastError.setState(false);
    useCoastReady.setState(true);
    return () => { useCoastReady.setState(false); useCoastError.setState(false); };
  }, [studio, rig]);
  // Keep the factory rig as the source for physics, handles and cockpit controls.
  // Hide it only after both private components have loaded and validated.
  useLayoutEffect(() => {
    const roots = [stock, ...(wheels ?? []).flatMap(w => w ? [w.carrier] : [])];
    const was = roots.map(item => item.visible);
    return () => { roots.forEach((item,i) => { item.visible = was[i]; }); invalidate(); };
  }, [stock, wheels, invalidate]);

  useFrame(() => advanceExterior(rig, data, own, props));
  return <primitive object={rig.root} dispose={null}/>;
}

// The renderer owns these mutable scene objects. Advance them together after
// the source vehicle's wheel, hinge and camera controllers have run.
function advanceExterior(
  rig: ReturnType<typeof assembleCoast>, data: { inverse: Quaternion; rotation: Quaternion; point: Vector3 },
  own: boolean, {variant, stock, floor, hinges, garage, inside, body, wheels, entityId, setup}: Source & {variant:number},
) {
  const first = inside ? inside() : !!wheels && !setup && own && useGameStore.getState().camera === "FIRST_PERSON";
  stock.visible = first;
  for (const w of wheels ?? []) if (w) w.carrier.visible = first;
  rig.root.visible = !first;
  if (first) return;
  const network = useMotionView.getState();
  const entity = garage || setup ? undefined : snapshotEntity(network.snapshot, entityId ?? network.playerId);
  const collider = entity?.collider;
  const reference = floor ?? (collider?.nominal_wheel_center_y ?? 0) - (collider?.wheel_radius ?? .33);
  rig.root.position.y = reference;
  rig.choose(variant, entity?.health?.road_parts ?? 0);
  for (const d of rig.doors) {
    // The imported L/R names use the opposite convention to the BRZ cockpit.
    // Pair hinges by physical side for the studio and the boarding animation.
    const key = d.side > 0 ? "left" : "right";
    const hinge = hinges?.find(h => (h.part === "door-left" || h.part === "door-right") &&
      Math.sign(h.pivot.position.x) === d.side);
    const pivot = hinge?.pivot ?? stock.getObjectByName("brz-door-" + key);
    d.move(pivot?.rotation.y ?? 0);
  }
  rig.hood.rotation.x = hinges?.find(h => h.part === "hood")?.pivot.rotation.x ?? 0;
  rig.trunk.rotation.x = hinges?.find(h => h.part === "trunk")?.pivot.rotation.x ?? 0;
  if (!body?.current || !wheels || setup) return;
  const pose = body.current;
  data.inverse.copy(pose.quaternion).invert();
  for (let i=0; i<rig.wheels.length; ++i) {
    const original = wheels[i];
    if (!original) continue;
    const {pivot, spin, definition} = rig.wheels[i];
    const center = data.point.copy(original.carrier.position).sub(pose.position).applyQuaternion(data.inverse);
    const travel = center.y - original.radius - reference;
    // The stock arch has less bump clearance than the flared arch.
    pivot.position.y = definition.center[1] + MathUtils.clamp(travel, -.055, variant < 4 ? .020 : .036);
    data.rotation.copy(data.inverse).multiply(original.carrier.quaternion);
    pivot.quaternion.copy(data.rotation);
    pivot.rotation.set(0, MathUtils.clamp(pivot.rotation.y, -.6, .6), 0);
    spin.quaternion.copy(original.spin.quaternion);
  }
}
