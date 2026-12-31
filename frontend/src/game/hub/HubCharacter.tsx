import { benchById } from "./hubBenches";
import { prepareBenchHero, prepareBusHero } from "../../vehicles/bus/busHero";
import { localBusProgress } from "../../vehicles/bus/busPassengerView";
import { isCompleteRookDorian } from "../characters/rookDorian";
import type { BusSpot } from "../../vehicles/bus/busLayout";
import { prepareKayakPaddler, type PaddleStroke } from "./kayakPaddler";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useFrame } from "@react-three/fiber";
import { type Group, Mesh, Vector3, Quaternion, type Camera, type Object3D } from "three";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { usesFittedAnimation } from "../characters/animationFit";
import { fittedHairAsset, ROOK_ID, VILLAGER_ID, type CharacterLook } from "../characters/characterCatalog";
import packTops from "../../../../packages/wardrobe-catalog/pack7-top-exports.json";
import { localHairUrl, restoreHairFile, subscribeHairFiles } from "../characters/previewHairFile";
import { useCommittedResource } from "../characters/useCommittedResource";
import { prepareGaragePointLights } from "../preview/garagePointLights";
import { createAmbientBlink } from "../characters/ambientBlink";
import { applyVillagerLook, prepareVillager, villagerModelUrl } from "../characters/villagerModel";
import type { WardrobeRemoval } from "../characters/wardrobeGarments";
import { resolveRetainedWardrobePreview, resolveWardrobePreview, type WardrobeAssetSources, type WardrobePreview } from "../characters/wardrobePreviewAssets";
import { createHubCharacterMotion, type HubGesture } from "./hubCharacterMotion";
import type { createHubPullUp, PullUpFrame } from "./hubPullUp";
import type { HubActor } from "./hubStore";
import { hubTransitionAssetPending, hubTransitionAssetReady, hubTransitionSeconds, setHubTransitionFocus, useHubTransitionStore } from "./hubTransitionStore";
import { readHubVehicleRig } from "./hubVehicleRig";
import { createHubVehiclePerformance } from "./hubVehiclePerformance";
import { usePreparedHero, usePreparedHeroPreview } from "../characters/usePreparedHero";
import { createDriverViewMask, prepareLocalHeroSeat } from "../../vehicles/drivers/localHeroSeat";
import type { RosterEntity } from "../../vehicles/rosterSelector";
import { useGameStore } from "../../store/presentation/gameStore";
import { useInputStore } from "../../store/input/inputStore";
import { unpackCockpit } from "../../store/input/protocol/cockpitMasks";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { advanceSwitchGrip } from "../../vehicles/drivers/driverSteeringPose";
import { sampleDriverSteering } from "../../vehicles/drivers/driverSteering";

type AssetReady = (url: string, scene: Object3D | null) => void;
/** A caller supplies a paddle next to the character under the same seat and updates
 * stroke/crew state independently of React renders. An absent stroke means a vacant seat. */
export type KayakPlayback = {
  paddle: Group;
  seat: "operator" | "bow";
  occupants: () => 1 | 2;
  stroke: () => PaddleStroke | undefined;
};
type Playback = { garageSubject?: boolean; bus?: BusSpot; pullUp?: ReturnType<typeof createHubPullUp>; kayak?: KayakPlayback; actorId: string; readActor: () => HubActor | undefined; readVehicle?: () => RosterEntity | undefined; gesture?: HubGesture };

function HeroAsset({ url, onReady }: { url: string; onReady: AssetReady }) {
  const { scene } = useAssetGLTF(url);
  useLayoutEffect(() => onReady(url, scene), [url, scene, onReady]);
  return null;
}

function FailedAsset({ url, onReady }: { url: string; onReady: AssetReady }) {
  useLayoutEffect(() => onReady(url, null), [url, onReady]);
  // Keep this actor's settled failure, but do not leave a rejected global GLTF
  // promise cached forever. A later actor/re-entry may make one fresh attempt.
  useEffect(() => () => useAssetGLTF.clear(url), [url]);
  return null;
}

/** An asset failure stays local to this actor. The ground marker retains the
 * actor's position while the world and existing interaction targets stay live.
 */
function HeroStatus({ actorId, failed = false }: { actorId: string; failed?: boolean }) {
  return <group name={`hub-character-${failed ? "unavailable" : "loading"}-${actorId}`}>
    <mesh position={[0, .015, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => {}}>
      <ringGeometry args={[.22, .26, 16]} /><meshBasicMaterial color={failed ? "#d58b66" : "#e3ba70"} transparent opacity={.65} depthWrite={false} />
    </mesh>
  </group>;
}

function ReadyHero({ pullUp, preview, canPrepare, actorId, readActor, readVehicle, gesture, local, kayak, bus, garageSubject }: Playback & { preview: WardrobePreview; canPrepare: boolean; local: boolean }) {
  const { scene, look, hairSource, garments, garmentBody, corsetScene, corsetSet } = preview;
  const systemMotion = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const removedKey = look.removedClothing.join("|");
  const removedClothing = useMemo(() => removedKey ? removedKey.split("|") as WardrobeRemoval[] : [], [removedKey]);
  const fitted = usesFittedAnimation(look);
  const rookLayers = preview.rookLayers;
  const rookSlots = rookLayers && look.rookWardrobe?.slots;
  const createModel = useCallback(() => prepareVillager(scene, {
      rookWardrobe: rookSlots && { slots: rookSlots }, rookLayers,
      female: look.female, animateFace: true, bag: look.bag, fitted, garments, garmentBody, hairSource, removedClothing,
      corsetSource: corsetScene && corsetSet ? { set: corsetSet, scene: corsetScene } : undefined,
    }), [scene, rookSlots, rookLayers, look.female, look.bag, fitted, garments, garmentBody, hairSource, removedClothing, corsetScene, corsetSet]);
  const model = usePreparedHero(createModel, preview, local);
  // Posture is sampled on the existing actor. Changing seats must never
  // tear down its skeleton, controller, blink or first-person head mask.
  const aboard = !!bus;
  // Passenger models arrive after the vehicle pass. Give each its own
  // roster lighting and restore the material hooks before releasing it.
  useLayoutEffect(() => {
    if (model && garageSubject) return prepareGaragePointLights(model.root, "subject");
  }, [model, garageSubject]);
  const create = useCallback(() => {
    if (!model) return { model: null, applyLook() {}, update() {}, dispose() {} };
      model.root.userData.hubActorId = actorId;
      model.root.traverse(object => { if (object instanceof Mesh) object.raycast = () => {}; });
      // Driving needs one seated fit. Build the walking clips only when
      // this same model is actually on foot or performing an entry/exit.
      let motion: ReturnType<typeof createHubCharacterMotion> | undefined;
      const walking = () => motion ??= createHubCharacterMotion(model.root);
      let transitionPlayback: ReturnType<typeof createHubVehiclePerformance>;
      let seated: ReturnType<typeof prepareLocalHeroSeat>;
      let seatedVehicle: RosterEntity["vehicle_id"];
      const focus = new Vector3(), lookDirection = new Vector3(), carRotation = new Quaternion();
      let paddler: ReturnType<typeof prepareKayakPaddler>;
      let bench: { id: string; rig: NonNullable<ReturnType<typeof prepareBenchHero>> } | undefined;
      let busRider: ReturnType<typeof prepareBusHero>;
      const originalVisibility = model.root.visible;
      const faceMask = (kayak || aboard) && local ? createDriverViewMask(model.root, model.fittedHair) : undefined;
      let switchGrip = 0;
      const head = model.root.getObjectByName("head") ?? model.root;
      const presentation = { pullUp: undefined as PullUpFrame | undefined, feet: [0, 0, 0] as [number, number, number], yaw: 0 };
      const presentedActor = { feet: undefined as HubActor["feet"] | undefined, speed: 0, grounded: true, swimming: false,
        parkour: undefined as HubActor["parkour"], taxi: undefined as HubActor["taxi"],
        partner: undefined as HubActor["partner"],
        climbing: false, climb_mode:undefined as "ascending" | "hanging" | "cornering" | undefined,
        climb_contact: undefined as HubActor["climb_contact"], climb_shift:0, vaulting:false, vault_progress:0, vault_height:0, vault_front:0,
        vertical_speed:undefined as number | undefined, dead: false, presentation };
      const blink = createAmbientBlink(model.root);
      return { model, blink,
        applyLook(nextLook: CharacterLook) {
          applyVillagerLook(model, nextLook);
          // The catalog keeps Vesper's bonnet. Authored NPC/legacy looks opt
          // out on this owned clone, without changing the creator's defaults.
          if (nextLook.appearance.headwear === "none" && !nextLook.requiresBonnet && model.hat) model.hat.visible = false;
        },
        update(delta: number, actor?: HubActor, gesture?: HubGesture, car?: RosterEntity, frameTime = 0, camera?: Camera,
          bus?: BusSpot, phase?: number) {
          if (bus) {
            if (!busRider && model.root.parent) busRider = prepareBusHero(model.root, bus);
            const progress = busRider?.update(bus, delta, usePreferencesStore.getState().reducedMotion, phase);
            model.root.visible = Boolean(busRider);
            faceMask?.update(useGameStore.getState().camera === "FIRST_PERSON");
            model.detachedCorset?.updateShoulders?.();
            return progress;
          }
          if (kayak) {
            const count = kayak.occupants();
            const occupied = kayak.seat === "operator" || count === 2;
            const stroke = occupied ? kayak.stroke() : undefined;
            if (!paddler && model.root.parent) paddler = prepareKayakPaddler(model.root, kayak.paddle);
            model.root.visible = Boolean(paddler && stroke);
            kayak.paddle.visible = model.root.visible;
            if (stroke && paddler) {
              const role = kayak.seat === "bow" ? "bow" : count === 2 ? "stern" : "solo";
              paddler.update(stroke, role);
            }
            faceMask?.update(useGameStore.getState().camera === "FIRST_PERSON");
            model.detachedCorset?.updateShoulders?.();
            return;
          }
          const transition = useHubTransitionStore.getState().transitions[actorId];
          const rig = readHubVehicleRig(actorId);
          if (transitionPlayback && transitionPlayback.transition !== transition) {
            transitionPlayback.stop(); transitionPlayback = undefined; setHubTransitionFocus(actorId);
          }
          if (actor || transition) { switchGrip = 0; seated?.stop(); seated = undefined; }
          const slot = actor?.bench && benchById(actor.bench);
          if (bench && (!actor || transition || actor.dead || actor.taxi || actor.climbing || actor.swimming ||
              !actor.grounded || Math.abs(actor.speed) > .4 || (slot && slot.id !== bench.id))) {
            bench.rig.stop(); bench = undefined;
          }
          if (slot && !transition && !bench && model.root.parent) {
            motion?.reset();
            const pose = prepareBenchHero(model.root, slot.height);
            if (pose) bench = { id: slot.id, rig: pose };
          }
          if (bench) {
            const still = usePreferencesStore.getState().reducedMotion || systemMotion?.matches;
            if (bench.rig.update(!!slot, delta, still) < 1 || slot) {
              model.root.visible = true;
              model.detachedCorset?.updateShoulders?.();
              return;
            }
            bench.rig.stop(); bench = undefined;
          }
          if (transition && rig && actor && !transitionPlayback)
            transitionPlayback = createHubVehiclePerformance(model.root, rig, transition, actor, walking());
          model.root.visible = Boolean(actor) && (!transition || Boolean(transitionPlayback));
          if (transitionPlayback) {
            transitionPlayback.sample(hubTransitionSeconds(transition!), delta);
            head.getWorldPosition(focus);
            setHubTransitionFocus(actorId, focus.toArray());
          } else if (!transition && actor) {
            const parent = model.root.parent;
            if (parent) { parent.position.toArray(presentation.feet); presentation.yaw = parent.rotation.y; }
            presentation.pullUp = pullUp?.active ? pullUp.frame : undefined;
            presentedActor.feet = actor.feet;
            presentedActor.parkour = actor.parkour;
            presentedActor.taxi = actor.taxi;
            presentedActor.partner = actor.partner;
            presentedActor.speed = actor.speed; presentedActor.grounded = actor.grounded;
            presentedActor.swimming = actor.swimming === true;
            presentedActor.climbing = actor.climbing === true;
            presentedActor.climb_contact = actor.climb_contact;
            presentedActor.climb_mode = actor.climb_mode;
            presentedActor.climb_shift = actor.climb_shift ?? 0;
            presentedActor.vaulting = actor.vaulting === true;
            presentedActor.vault_progress = actor.vault_progress ?? 0;
            presentedActor.vault_height = actor.vault_height ?? 0;
            presentedActor.vault_front = actor.vault_front ?? 0;
            presentedActor.vertical_speed = actor.vertical_speed;
            presentedActor.dead = actor.dead === true;
            walking().update(delta, parent ? presentedActor : actor, gesture);
          } else if (!transition && car) {
            if (seatedVehicle !== car.vehicle_id) { switchGrip = 0; seated?.stop(); seated = undefined; }
            if (!seated) {
              motion?.reset(); seated = prepareLocalHeroSeat(model.root, car.vehicle_id, model.fittedHair, actorId);
              seatedVehicle = car.vehicle_id;
            }
            model.root.visible = Boolean(seated);
            if (local && seated) {
              const firstPerson = useGameStore.getState().camera === "FIRST_PERSON";
              const input = useInputStore.getState().input;
              const steering = sampleDriverSteering(actorId, seated.vehicle, input.steer, frameTime);
              const data = firstPerson && seated.vehicle === "brz" ? useVehicleTelemetryStore.getState().data : undefined;
              const reducedMotion = usePreferencesStore.getState().reducedMotion;
              const speed = data?.speedKph ?? (data ? (useNetworkStore.getState().getMe()?.speed ?? Infinity) * 3.6 : Infinity);
              if (data && camera && model.root.parent && (switchGrip || Math.abs(speed) < 4)) {
                const facing = camera.getWorldDirection(lookDirection)
                  .applyQuaternion(model.root.parent.getWorldQuaternion(carRotation).invert());
                switchGrip = advanceSwitchGrip(switchGrip, facing, speed, steering, delta, reducedMotion);
              } else switchGrip = 0;
              const controls = data?.signal === "live" ? unpackCockpit(data.cockpitMask ?? undefined) : undefined;
              seated.update(firstPerson, steering, data && controls ? {
                automatic: controls.automatic,
                speedKph: data.speedKph, handbrake: input.handbrake,
                parking: data.parkingFraction ?? controls.parkingStrength / 3,
                gear: data.gear, throttle: input.throttle, brake: input.brake, delta,
                reducedMotion,
              } : undefined, switchGrip);
            }
          }
          model.detachedCorset?.updateShoulders?.();
        },
        dispose() {
          blink.clear();
          faceMask?.restore();
          bench?.rig.stop();
          busRider?.stop();
          paddler?.stop();
          if (kayak || aboard) model.root.visible = originalVisibility;
          seated?.stop(); transitionPlayback?.stop(); setHubTransitionFocus(actorId); motion?.dispose();
        },
      };
  }, [model, actorId, local, kayak, aboard, pullUp, systemMotion]);
  const resources = useCommittedResource(create);
  const preparing = useHubTransitionStore(s => s.preparing?.actorId === actorId);
  useLayoutEffect(() => {
    resources?.applyLook(look);
  }, [resources, look]);
  useLayoutEffect(() => {
    if (resources?.model && preparing && canPrepare) hubTransitionAssetReady(actorId, "hero");
    else if (preparing) hubTransitionAssetPending(actorId, "hero");
    return () => hubTransitionAssetPending(actorId, "hero");
  }, [resources, preparing, canPrepare, actorId]);
  useFrame((state, delta) => {
    const actor = readActor();
    resources?.blink?.clear();
    const phase = local && bus ? localBusProgress(state.clock, actorId, bus) : undefined;
    const progress = resources?.update(garageSubject ? Math.min(delta, .1) : delta,
      actor, gesture, readVehicle?.(), state.clock.elapsedTime, state.camera, bus, phase);
    if (garageSubject && bus && progress != null && progress !== Number(bus.standing)) state.invalidate();
    if (resources?.model?.root.visible && look.appearance.eye_effect === "soft-glow") {
      const still = usePreferencesStore.getState().reducedMotion || systemMotion?.matches;
      resources.model.applyFaceColors.sampleEyeEffect(still ? 0 : state.clock.elapsedTime);
    }
    if (resources?.model?.root.visible && !usePreferencesStore.getState().reducedMotion) {
      resources.blink.sample(state.clock.elapsedTime);
    }
  }, -10);
  return resources?.model ? <primitive object={resources.model.root} dispose={null} /> : null;
}

/** One cloned full hero per actor; shared GLTF sources stay in the asset cache.
 * This renderer has no garage boarding, fitting, turntable or emote state.
 */
export function HubCharacter({ look, allowLocalAssetFiles = false, heroOnly = false, ...playback }: Playback & {
  look: CharacterLook; allowLocalAssetFiles?: boolean; heroOnly?: boolean;
}) {
  const strict = heroOnly || !!playback.bus;
  const [active, setActive] = useState<WardrobePreview>();
  const retained = usePreparedHeroPreview(look, allowLocalAssetFiles);
  const transitioning = useHubTransitionStore(s => Boolean(s.transitions[playback.actorId]));
  const [sources, setSources] = useState<WardrobeAssetSources>({});
  const onReady = useCallback<AssetReady>((url, scene) => setSources(current => current[url] === scene
    ? current : { ...current, [url]: scene }), []);
  const selectedHair = allowLocalAssetFiles ? fittedHairAsset(look.character.id, look.appearance.hair) : undefined;
  const fileStyle = selectedHair?.previewFromFile ? selectedHair : undefined;
  const topFile = allowLocalAssetFiles ? packTops.find(item => item.id === look.garments?.top) : undefined;
  const hairFileUrl = useSyncExternalStore(subscribeHairFiles, () => fileStyle && localHairUrl(fileStyle), () => undefined);
  const topFileUrl = useSyncExternalStore(subscribeHairFiles, () => topFile && localHairUrl(topFile), () => undefined);
  useEffect(() => { if (fileStyle) void restoreHairFile(fileStyle); }, [fileStyle]);
  useEffect(() => { if (topFile) void restoreHairFile(topFile); }, [topFile]);
  const preferredUrl = villagerModelUrl(look, "portrait");
  const resolved = useMemo(() => retained
    ? resolveRetainedWardrobePreview(retained, sources, active, hairFileUrl)
    : preferredUrl ? resolveWardrobePreview({
    preferredUrl, look, kind: "portrait", villageKind: "portrait", sources, previous: active,
    allowStockHair: !strict, hairFileUrl, topFileUrl,
  }) : { scene: null, pendingUrls: [], unavailable: true, preview: undefined, optionalHairUrl: undefined },
  [retained, preferredUrl, look, sources, active, hairFileUrl, topFileUrl, strict]);
  // Keep a complete dressed rig while its replacement is loading. The resolver
  // stabilizes preview references, including dye-only edits of the same rig.
  if (resolved.preview !== active && (!transitioning || active?.look.character.id !== look.character.id)) setActive(resolved.preview);
  const failed = resolved.scene === null;
  const complete = strict && active && active.look.character.id === look.character.id && !failed &&
    !resolved.unavailable && !resolved.pendingUrls.length && !resolved.optionalHairUrl &&
    (look.character.id === VILLAGER_ID || (look.character.id === ROOK_ID && isCompleteRookDorian(active.scene)));
  const shown = strict ? (complete ? active : undefined) :
    active && (!failed || active.look.character.id === look.character.id) ? active : undefined;
  const urls = [...resolved.pendingUrls, ...(resolved.optionalHairUrl ? [resolved.optionalHairUrl] : [])];
  return <>
    {[...new Set(urls)].map(url => <AssetBoundary key={url} fallback={<FailedAsset url={url} onReady={onReady} />}>
      <Suspense fallback={null}><HeroAsset url={url} onReady={onReady} /></Suspense>
    </AssetBoundary>)}
    {shown ? <AssetBoundary key={shown.scene.uuid} fallback={strict ? null : <HeroStatus actorId={playback.actorId} failed />} resetKey={shown.look.outfit.id}>
      <ReadyHero preview={shown} local={allowLocalAssetFiles} canPrepare={Boolean(retained) || shown.look === look && !resolved.pendingUrls.length && !resolved.unavailable} {...playback} />
    </AssetBoundary> : !strict && <HeroStatus actorId={playback.actorId} failed={failed} />}
  </>;
}
