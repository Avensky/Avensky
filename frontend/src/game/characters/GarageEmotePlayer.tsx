import { pullOn, waistFit, type DressingClock } from "./clothingChange";
import { WalkContext } from "../preview/garageWalkInput";
import { runRequest, walkRequest, garageWalkingCycle } from "./garageWalkingCycle";
import { GarageIdleAnimation } from "../dialogue/garageDialogueRuntime";
import { MIRROR_MAKEUP_EMOTES, makeupPreviewEmote, type MirrorCheckFit } from "./mirrorCheck";
import { useFittingTurnStore } from "./fittingControlsStore";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AnimationMixer, LoopOnce, MathUtils, type AnimationAction, type Group, type Object3D } from "three";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { selectCharacterSlot, useSocialStore } from "../../store/social/socialStore";
import { GARAGE_REST_SECONDS, automaticGarageEmoteIds, buildEmoteClips, buildGarageEmotes, findGaragePreviewEmote, garageBreathing, type Emote } from "./garageEmotes";
import { createAmbientBlink } from "./ambientBlink";
import { skipHiddenCharacterRaycasts } from "./characterPreviewRaycast";
import { failCockpitPreview, useCharacterPreviewStore } from "./characterPreviewStore";
import { DriverBag } from "./DriverBag";
import { availableVictoryEmotes, type VictoryEmoteId } from "./victoryEmotes";
import { GARAGE_LEAN_ID, garageLeanPose, type GarageLeanFit } from "./garageLean";
import { COCKPIT_TAKES, type CockpitTake } from "./cockpitEmotes";
import { createEmoteProp, type EmoteProp, type EmotePropModel } from "./emoteProps";
import { bindFlagPoleGrip } from "./flagPoleGrip";
import type { CockpitPlayback, GarageCockpit } from "../preview/garageCockpit";
import { BRZ_ENTRY_SECONDS, BRZ_EXIT_SECONDS, DRIVE_OUT_DURATION, GARAGE_ENTRY_DURATION, GARAGE_ENTRY_START_SECONDS,
  sampleBrzEntry, sampleBrzExit, sampleDriveOut } from "../preview/garageDriveMotion";
import { useGarageDrive } from "../preview/garageDriveStore";
import { prepareGaragePointLights } from "../preview/garagePointLights";

import { personalityEmote, type CharacterPersonality } from "./characterPersonality";
import type { PieceColors } from "./clothingPieces";
import { keepHeldProp } from "./emotePropNotes";
import { POSE_SEQUENCE_ID, POSE_START_HOLD_SECONDS, posePackEmote } from "./posePack";
import { CREATED_EMOTE_ID, createdEmoteClip } from "./emoteAuthoring";
import { CLOSE_DRIVER_DOOR, CLOSE_PASSENGER_DOOR, ENTER_DRIVER, ENTER_PASSENGER, GaragePanelTarget, OPEN_DRIVER_DOOR, SIT_IN_CHAIR, chairSitClip, garageDoorForEmote, garagePanelForEmote, isDoorClosing, preparePanelOpening } from "./garageInteractions";
import { InteractionChair } from "./InteractionChair";
import { prepareBrzApproach } from "../preview/brzApproach";
import { CLOSE_BRZ_HOOD, INSPECT_BRZ_ENGINE, TWEAK_BRZ_ENGINE } from "./brzHoodMotion";
import { useVehicleStudioStore } from "../heroes/vehicleStudioStore";

import { EMOTE_FADE_SECONDS as FADE_SECONDS, RosterEmotePlayback } from "./rosterEmotePlayback";

export type VictoryPlayback = { id: VictoryEmoteId; onFinish: () => void };

type CabinState = {
  cabin: CockpitPlayback | null;
  driveSeconds: number;
  take: { clip: CockpitTake; seconds: number } | null;
  doorOnly: boolean;
  preview: ReturnType<typeof useCharacterPreviewStore.getState>["emote"];
  idle: AnimationAction;
  rest: number;
};

function leaveCabin(current: CabinState | null, restSeconds: number) {
  if (!current?.cabin) return;
  current.cabin.stop();
  current.cabin = null;
  current.doorOnly = false;
  current.driveSeconds = 0;
  current.take = null;
  current.preview = null;
  current.idle.reset().setEffectiveWeight(1).play();
  current.rest = restSeconds;
}

type PropState = { props: Map<EmoteProp, EmotePropModel>; fitFlag?: () => void };
type PreviewRequest = CabinState["preview"];
type PreviewActions = PropState & { mixer: AnimationMixer; idle: AnimationAction; actions: Map<string, AnimationAction> };
type ActionSample = { time: number; weight: number; paused: boolean; enabled: boolean };
type PausedPreview = {
  root: Object3D;
  owner: string;
  request: PreviewRequest;
  idle: ActionSample;
  active: (ActionSample & { id: string }) | null;
  release: { elapsed: number; weight: number } | null;
  rest: number;
  next: number;
  elapsed: number;
  blink: number;
};

let pausedRigHandoffs = new WeakMap<Object3D, PausedPreview>();
useCharacterPreviewStore.subscribe((next, previous) => {
  if (!next.playbackPaused || next.insideCar || next.emote !== previous.emote) pausedRigHandoffs = new WeakMap();
});

function previewOwner() {
  const state = useSocialStore.getState();
  return JSON.stringify([state.view?.profile.id ?? state.profileOwner, selectCharacterSlot(state)]);
}

function fittingPivot(root: Object3D) {
  for (let parent = root.parent; parent; parent = parent.parent) {
    if (parent.name === "fitting-character-pivot") return parent;
  }
  return null;
}

function actionSample(action: AnimationAction): ActionSample {
  return { time: action.time, weight: action.getEffectiveWeight(), paused: action.paused, enabled: action.enabled };
}

function restoreAction(action: AnimationAction, sample: ActionSample) {
  action.reset().setEffectiveWeight(sample.weight).play();
  action.time = sample.time;
  action.paused = sample.paused;
  action.enabled = sample.enabled;
}

function compileGarageClip(root: Object3D, emote: Emote, state: PropState, selection = false) {
  if (emote.prop && !state.props.has(emote.prop)) {
    const prop = createEmoteProp(emote.prop);
    if (selection) prepareGaragePointLights(prop.root, "subject");
    state.props.set(emote.prop, prop);
    root.add(prop.root);
    if (emote.prop === "flag") state.fitFlag = bindFlagPoleGrip(root, prop);
  }
  return buildEmoteClips(root, [emote], state.props)[0];
}

function previewAction(root: Object3D, current: PreviewActions, preview: NonNullable<PreviewRequest>, options: {
  previewPacks: boolean; bag: boolean; leanFit?: GarageLeanFit; mirrorFit?: MirrorCheckFit; chair?: Object3D;
}) {
  const existing = current.actions.get(preview.id);
  if (existing) return existing;
  const { previewPacks, bag, leanFit, mirrorFit, chair } = options;
  const created = previewPacks ? preview.created : undefined;
  const pose = previewPacks ? posePackEmote(preview.id, preview.sequence) : undefined;
  if (preview.id === SIT_IN_CHAIR || created) current.idle.stop();
  const interaction = preview.id === SIT_IN_CHAIR ? chairSitClip(root, chair) : undefined;
  if (preview.id === SIT_IN_CHAIR && !interaction) return null;
  const fitting = preview.id === pullOn.id ? pullOn : preview.id === waistFit.id ? waistFit : undefined;
  const emote = fitting ?? interaction ?? (created ? createdEmoteClip(created) : pose)
    ?? (previewPacks ? makeupPreviewEmote(preview.id, mirrorFit) : undefined)
    ?? (preview.id === GARAGE_LEAN_ID && leanFit ? garageLeanPose(leanFit) : findGaragePreviewEmote(preview.id, bag));
  if (!emote) return undefined;
  // A replacement rig must compile against its own rest skeleton and UUIDs.
  current.idle.stop();
  const action = current.mixer.clipAction(compileGarageClip(root, emote, current)).setLoop(LoopOnce, 1);
  action.clampWhenFinished = Boolean(pose || interaction);
  current.actions.set(preview.id, action);
  current.idle.reset().play();
  return action;
}

export function GarageEmotePlayer({ dressing, root, bag = false, previewPacks = false, leanFit, mirrorFit, victory, cockpit, personality = "friendly", bagColors, paused = false, rosterEmote, onSelectionEnd }: {
  dressing?: DressingClock; root: Object3D; personality?: CharacterPersonality; bagColors?: PieceColors; bag?: boolean; previewPacks?: boolean; leanFit?: GarageLeanFit; mirrorFit?: MirrorCheckFit; victory?: VictoryPlayback; cockpit?: GarageCockpit; paused?: boolean; rosterEmote?: Emote; onSelectionEnd?: () => void;
}) {
  const invalidate = useThree(s => s.invalidate);
  const contextFit = useRef("");
  const lastInteraction = useRef<string | undefined>(undefined);
  const heldProp = useRef<Group>(null);
  const chairSeat = useRef<Group>(null);
  const pausedPreview = useRef<PausedPreview | null>(null);
  const previewFits = useRef({ leanFit, mirrorFit });
  useLayoutEffect(() => { previewFits.current = { leanFit, mirrorFit }; }, [leanFit, mirrorFit]);
  const panel = useContext(GaragePanelTarget);
  const onGarageIdleAnimation = useContext(GarageIdleAnimation);
  const walker = useContext(WalkContext);
  const panelPlayback = useRef<{
    opening: NonNullable<ReturnType<typeof preparePanelOpening>>;
    approach?: ReturnType<typeof prepareBrzApproach>;
    seconds: number;
    finished: boolean;
  } | null>(null);
  const openDoorApproach = useRef<ReturnType<typeof prepareBrzApproach>>(undefined);
  const exteriorHandoff = useRef<ReturnType<typeof prepareBrzApproach>>(undefined);
  const exitSeconds = useRef(0);
  const chairRequested = useCharacterPreviewStore(s => previewPacks && s.emote?.id === SIT_IN_CHAIR);
  const chairShown = useRef(false);
  useLayoutEffect(() => {
    if (previewPacks) return () => { chairShown.current = false; };
  }, [previewPacks]);
  const baseClips = useRef<{ root: Object3D; bag: boolean; clips: ReturnType<typeof buildGarageEmotes> }>(null);
  const reducedMotion = usePreferencesStore(state => state.reducedMotion);
  // Repeated identical authoring keys mark an actual stationary span. Moving
  // gestures must keep sampling, including any phone, flag or other held prop.
  const stillSpan = useMemo(() => {
    if (!rosterEmote || rosterEmote.prop) return null;
    const keys = rosterEmote.keys;
    const end = keys.findIndex(([, pose], index) => index > 0 && keys[index - 1][1] === pose);
    if (end < 1) return null;
    const from = Math.max(FADE_SECONDS, keys[end - 1][0] * rosterEmote.duration);
    const to = Math.min(rosterEmote.duration - FADE_SECONDS, keys[end][0] * rosterEmote.duration);
    return to > from ? { from, to } : null;
  }, [rosterEmote]);
  const selection = Boolean(rosterEmote);
  const held = useRef<{ wake: number; ready: boolean; until: number } | null>(null);
  const rosterFrameAt = useRef<number | null>(null);
  const blinkWake = useRef<number | undefined>(undefined);
  const restSeconds = previewPacks ? 4.5 : GARAGE_REST_SECONDS;
  const player = useRef<CabinState & PropState & {
    mixer: AnimationMixer;
    actions: Map<string, AnimationAction>;
    roster?: RosterEmotePlayback;
    automatic: AnimationAction[];
    active: AnimationAction | null;
    release: { elapsed: number; weight: number } | null;
    next: number;
    clicked: { id: string } | null;
    blink: ReturnType<typeof createAmbientBlink>;
    lastBlinkFrame: number | null;
    elapsed: number;
  }>(null);

  useLayoutEffect(() => {
    if (previewPacks) return skipHiddenCharacterRaycasts(root);
  }, [root, previewPacks]);

  useLayoutEffect(() => () => {
    if (selection) return;
    const current = player.current;
    const playback = panelPlayback.current;
    const view = useCharacterPreviewStore.getState();
    playback?.opening.stop();
    if (panel?.hinge.part.startsWith("door-") && playback?.finished && playback.approach && view.insideCar && current) {
      openDoorApproach.current = playback.approach;
    } else if (playback?.approach && view.emote && !view.insideCar && !reducedMotion) {
      playback.approach.releasePose();
      exteriorHandoff.current = playback.approach;
    } else playback?.approach?.stop();
    if (view.brzDoorReady) useCharacterPreviewStore.setState({ brzDoorReady: false });
    if (view.brzDoorBusy) useCharacterPreviewStore.setState({ brzDoorBusy: false });
    if (view.brzHoodBusy) useCharacterPreviewStore.setState({ brzHoodBusy: false });
    if (playback && !view.insideCar && view.brzExiting) useCharacterPreviewStore.setState({ brzExiting: false });
    panelPlayback.current = null;
    if (panel && current) current.idle.reset().setEffectiveWeight(1).play();
  }, [root, panel, reducedMotion, selection]);
  useLayoutEffect(() => () => {
    openDoorApproach.current?.stop();
    openDoorApproach.current = undefined;
    exteriorHandoff.current?.stop();
    exteriorHandoff.current = undefined;
    exitSeconds.current = 0;
    if (previewPacks) useCharacterPreviewStore.setState({ brzExitReady: false, brzExiting: false });
  }, [root, previewPacks]);

  useLayoutEffect(() => {
    if (!cockpit || reducedMotion) return;
    if (previewPacks) {
      useCharacterPreviewStore.setState({ cockpitAvailable: true });
      return () => {
        leaveCabin(player.current, restSeconds);
        useCharacterPreviewStore.setState({ cockpitAvailable: false });
      };
    }
    useGarageDrive.setState({ ready: true });
    return () => {
      leaveCabin(player.current, restSeconds);
      useGarageDrive.getState().leaveVehicle();
    };
  }, [cockpit, bag, reducedMotion, previewPacks, restSeconds]);

  useLayoutEffect(() => {
    if (!previewPacks || !leanFit || reducedMotion) return;
    useCharacterPreviewStore.setState({ leanAvailable: true });
    return () => useCharacterPreviewStore.setState({ leanAvailable: false });
  }, [previewPacks, leanFit, reducedMotion]);

  useLayoutEffect(() => {
    if (!previewPacks || !mirrorFit || reducedMotion) return;
    useCharacterPreviewStore.setState({ mirrorAvailable: true });
    return () => useCharacterPreviewStore.setState({ mirrorAvailable: false });
  }, [previewPacks, mirrorFit, reducedMotion]);

  useEffect(() => {
    const pivot = fittingPivot(root), owner = previewOwner();
    // The fitting pivot survives useCommittedResource's intentional null/model
    // commit. It scopes the handoff to this actor surface, even across unmount.
    const checkpoint = pausedPreview.current ?? (pivot ? pausedRigHandoffs.get(pivot) : null);
    pausedPreview.current = null;
    if (pivot) pausedRigHandoffs.delete(pivot);
    if (baseClips.current?.root !== root || baseClips.current.bag !== bag) baseClips.current = null;
    if (reducedMotion) return;
    const mixer = new AnimationMixer(root);
    const celebration = victory && availableVictoryEmotes(bag).find(emote => emote.id === victory.id);
    // These tracks bind to the prepared rig's UUIDs. A preview-mode change
    // resets playback and disposes temporary props, but can reuse the base tracks.
    let startupClips = baseClips.current?.clips;
    if (selection) {
      // Between roster emotes the neutral rig is at rest, so it can stop drawing.
      startupClips = buildEmoteClips(root, [{ id: "001", name: "Neutral", duration: 1, keys: [[0, {}], [1, {}]] }]);
    } else if (victory) {
      startupClips = buildEmoteClips(root, celebration ? [garageBreathing(bag), celebration] : [garageBreathing(bag)]);
    } else if (!startupClips) {
      startupClips = buildGarageEmotes(root, bag);
      baseClips.current = { root, bag, clips: startupClips };
    }
    const [breathing, ...clips] = startupClips;
    const idle = mixer.clipAction(breathing).play();
    if (previewPacks && useCharacterPreviewStore.getState().playbackPaused) mixer.update(0);
    const actions = new Map(clips.map(clip => [clip.name.split(" ")[0], mixer.clipAction(clip).setLoop(LoopOnce, 1)]));
    if (!selection) actions.set("001", mixer.clipAction(breathing.clone()).setLoop(LoopOnce, 1));
    const automatic = automaticGarageEmoteIds(bag)
      .flatMap(id => actions.get(id) ?? []);
    const blink = createAmbientBlink(root);
    const active = celebration ? actions.get(celebration.id)!.reset().setEffectiveWeight(0).play() : null;
    const props = new Map<EmoteProp, EmotePropModel>();
    player.current = { mixer, idle, actions, props,
      automatic, active, release: null, cabin: null, doorOnly: false, driveSeconds: 0, take: null, rest: restSeconds, next: 0, clicked: null, blink, lastBlinkFrame: null, elapsed: 0, preview: null };
    const state = player.current;
    const view = useCharacterPreviewStore.getState();
    // StrictMode also rebinds this same rig after effect cleanup. The request
    // and owner guards apply equally to that replay and a replacement model.
    if (checkpoint && checkpoint.root.name === root.name && checkpoint.owner === owner
      && previewPacks && !selection && !victory && view.playbackPaused
      && !view.insideCar && view.emote === checkpoint.request) {
      const request = checkpoint.active && checkpoint.request?.id === checkpoint.active.id ? checkpoint.request : checkpoint.active && { id: checkpoint.active.id };
      const resumed = request ? previewAction(root, state, request, {
        previewPacks, bag, ...previewFits.current, chair: chairSeat.current ?? undefined,
      }) : undefined;
      if (!checkpoint.active || resumed) {
        state.preview = checkpoint.request;
        state.active = resumed ?? null;
        state.release = checkpoint.release;
        state.rest = checkpoint.rest; state.next = checkpoint.next; state.elapsed = checkpoint.elapsed;
        restoreAction(idle, checkpoint.idle);
        if (resumed && checkpoint.active) restoreAction(resumed, checkpoint.active);
        // Do not advance time or clear pause: sample the recompiled fit once.
        mixer.update(0);
        state.fitFlag?.();
        contextFit.current = JSON.stringify([previewFits.current.mirrorFit, previewFits.current.leanFit]);
        if (heldProp.current) heldProp.current.visible = keepHeldProp(checkpoint.active?.id, checkpoint.request?.id === SIT_IN_CHAIR);
        blink.apply(checkpoint.blink);
        root.updateMatrixWorld(true);
        invalidate();
      }
    }
    if (selection) {
      state.roster = new RosterEmotePlayback(mixer, idle, emote => compileGarageClip(root, emote === walkRequest || emote === runRequest ? garageWalkingCycle(root, emote === runRequest).emote : emote, state, true));
      invalidate();
    }
    return () => {
      const view = useCharacterPreviewStore.getState();
      // The request object distinguishes the current take from a replay of the
      // same ID. Cabin/panel samplers retain their separate interaction owner.
      if (previewPacks && view.playbackPaused && !selection && !victory && !state.cabin && !panelPlayback.current
        && !view.insideCar && !garagePanelForEmote(view.emote?.id) && !garageDoorForEmote(view.emote?.id) && state.preview === view.emote) {
        const id = state.active && [...state.actions].find(([, action]) => action === state.active)?.[0];
        pausedPreview.current = {
          root, owner, request: state.preview, idle: actionSample(idle),
          active: state.active && id ? { id, ...actionSample(state.active) } : null,
          release: state.release && { ...state.release }, rest: state.rest, next: state.next, elapsed: state.elapsed,
          blink: blink.weight,
        };
        if (pivot) pausedRigHandoffs.set(pivot, pausedPreview.current);
      }
      window.clearTimeout(blinkWake.current);
      blinkWake.current = undefined;
      state.cabin?.stop();
      player.current = null;
      blink.clear();
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      props.forEach(prop => prop.dispose());
    };
  }, [reducedMotion, root, bag, victory, previewPacks, restSeconds, selection, invalidate]);

  useLayoutEffect(() => {
    if (!rosterEmote) return;
    rosterFrameAt.current = null;
    invalidate();
    return () => {
      window.clearTimeout(blinkWake.current);
      blinkWake.current = undefined;
      if (held.current) window.clearTimeout(held.current.wake);
      held.current = null;
    };
  }, [root, rosterEmote, paused, invalidate]);

  useFrame(({ frameloop }, delta) => {
    const current = player.current;
    if (!current) return;
    if (paused || (previewPacks && useCharacterPreviewStore.getState().playbackPaused)) {
      current.lastBlinkFrame = null;
      return;
    }
    // Remove only last frame's ambient contribution before any sampler reads
    // the rig, including action binding, a parked cabin or a held roster pose.
    current.blink.clear();
    const now = performance.now();
    current.elapsed += frameloop === "demand" && current.lastBlinkFrame !== null
      ? (now - current.lastBlinkFrame) / 1000 : Math.min(delta, .1);
    current.lastBlinkFrame = now;
    advancePose(current, delta);
    const action = current.roster?.active ?? current.active;
    const until = action?.getClip().userData.authoredLidsUntil;
    const directed = action && typeof until === "number" && action.time < until;
    if (current.roster?.blending || directed) return;
    const nextBlink = current.blink.sample(current.elapsed);
    if (frameloop === "demand" && (!current.roster?.active || held.current)) {
      // A held roster pose, neutral rest or parked car can sleep. Wake only the few
      // frames needed to close and reopen the eyes, then sleep again.
      if (nextBlink === 0) invalidate();
      else if (Number.isFinite(nextBlink) && blinkWake.current === undefined) {
        blinkWake.current = window.setTimeout(() => {
          blinkWake.current = undefined;
          invalidate();
        }, Math.ceil(nextBlink * 1000));
      }
    }
  }, cockpit ? -.5 : -.125);

  function advancePose(current: NonNullable<typeof player.current>, delta: number) {
    const hold = held.current;
    if (hold && !hold.ready && !walker?.moving) return;
    if (hold && walker?.moving) window.clearTimeout(hold.wake);
    held.current = null;
    let step = Math.min(delta, .1);
    if (rosterEmote) {
      // GPU stalls and demand-render sleeps are visible elapsed time. Start the
      // clock on this request's first frame so the preceding neutral rest is free.
      const now = performance.now();
      step = rosterFrameAt.current === null ? 0 : (now - rosterFrameAt.current) / 1000;
      rosterFrameAt.current = now;
      const roster = current.roster;
      if (!roster) return;
      if (walker?.moving) {
        roster.select(walker.running ? runRequest : walkRequest);
        if (heldProp.current) heldProp.current.visible = false;
        const phase = (walker.distance / garageWalkingCycle(root, walker.running).stride) % 1;
        roster.update(Math.min(.08, step), phase);
        invalidate();
        return;
      }
      if (roster.select(rosterEmote)) onGarageIdleAnimation?.(rosterEmote.id);
      const active = roster.active;
      if (!active) return;
      if (hold) step = Math.max(step, hold.until - active.time);
      if (heldProp.current) heldProp.current.visible = keepHeldProp(rosterEmote.id, false);
      const finished = roster.update(step);
      current.fitFlag?.();
      if (finished) {
        if (heldProp.current) heldProp.current.visible = true;
        onSelectionEnd?.();
      } else if (stillSpan && !roster.blending && active.time >= stillSpan.from && active.time < stillSpan.to) {
        const until = stillSpan.to;
        // Both hold keys are identical. Camera redraws leave the rig alone.
        const wake = window.setTimeout(() => {
          if (held.current?.wake !== wake) return;
          held.current.ready = true;
          invalidate();
        }, (until - active.time) * 1000);
        held.current = { wake, until, ready: false };
      } else invalidate();
      return;
    }
    const view = useCharacterPreviewStore.getState();
    const drive = useGarageDrive.getState();
    const garageStation = !selection && !previewPacks && drive.stage !== "idle";
    const driveOut = garageStation && drive.stage !== "station";
    const preview = previewPacks ? view.emote : garageStation ? drive.steering : current.clicked;
    const driving = garageStation || (previewPacks && view.insideCar);
    if (!selection && !view.insideCar && view.brzExitReady) useCharacterPreviewStore.setState({ brzExitReady: false });
    if (!view.brzExiting) exitSeconds.current = 0;
    if (exteriorHandoff.current && !view.emote && !view.insideCar) {
      exteriorHandoff.current.stop();
      exteriorHandoff.current = undefined;
    }
    if (openDoorApproach.current && !view.insideCar && !view.brzExiting) {
      leaveCabin(current, restSeconds);
      openDoorApproach.current.stop();
      openDoorApproach.current = undefined;
    }
    const doorOnly = previewPacks && !view.insideCar && preview?.id === OPEN_DRIVER_DOOR && drive.hasDoor;
    const enterPassenger = preview?.id === ENTER_PASSENGER;
    const enterSeat = enterPassenger || preview?.id === ENTER_DRIVER;
    const fittedDoor = panel?.clearance && panel.hinge.part.startsWith("door-") && garageDoorForEmote(preview?.id);
    if (panel && preview && (garagePanelForEmote(preview.id) === panel.hinge.part || fittedDoor)) {
      if (!panelPlayback.current || current.preview !== preview) {
        leaveCabin(current, restSeconds);
        const previous = panelPlayback.current;
        if (enterSeat && previous?.finished && previous.approach
          && Math.abs(panel.hinge.angle - panel.hinge.open) < .005) {
          useCharacterPreviewStore.setState({ insideCar: true, brzPassenger: enterPassenger, emote: null });
          return;
        }
        const closingDoor = isDoorClosing(preview.id);
        const exitApproach = view.brzExiting && closingDoor ? openDoorApproach.current : undefined;
        if (exitApproach) {
          exitApproach.resumeAtDoor();
          openDoorApproach.current = undefined;
        }
        const previousApproach = previous?.approach ?? exitApproach ?? exteriorHandoff.current;
        const alreadyAtPanel = previous?.finished && (panel.hinge.hoodProp || fittedDoor)
          && !closingDoor && !isDoorClosing(current.preview?.id) ? previous.approach : undefined;
        exteriorHandoff.current = undefined;
        previous?.opening.stop();
        if (previousApproach && !alreadyAtPanel) {
          previousApproach.releasePose();
          previousApproach.resumeAtDoor();
        }
        current.active?.stop();
        current.active = null;
        current.release = null;
        current.idle.stop();
        current.preview = preview;
        const approach = alreadyAtPanel ?? (panel.clearance && panel.actor.current
          ? prepareBrzApproach(root, panel.actor.current, panel.clearance, panel.hinge, closingDoor, previousApproach?.restoreParked) : undefined);
        const opening = preparePanelOpening(root, panel.hinge, preview.id === INSPECT_BRZ_ENGINE, Boolean(approach), approach?.outward, preview.id);
        if (!opening || (panel.clearance && !approach)) {
          (approach ?? previousApproach)?.stop();
          current.idle.reset().setEffectiveWeight(1).play();
          useCharacterPreviewStore.setState({ emote: null, brzExiting: false, cockpitError: preview.id === TWEAK_BRZ_ENGINE
            ? "Open and prop the BRZ hood before tweaking the engine." : "This driver cannot reach the selected panel." });
          return;
        }
        panelPlayback.current = { opening, approach, seconds: alreadyAtPanel?.duration ?? 0, finished: false };
        if (panel.hinge.hoodProp) {
          useCharacterPreviewStore.setState({ brzHoodBusy: true });
        }
        if (fittedDoor) useCharacterPreviewStore.setState({ brzDoorBusy: true });
      }
      if (heldProp.current) heldProp.current.visible = false;
      const playback = panelPlayback.current;
      const travel = playback.approach?.duration ?? 0;
      const end = travel + playback.opening.duration;
      playback.seconds = Math.min(end, playback.seconds + step);
      const positionDriver = () => playback.approach?.sample(playback.seconds, step);
      if (playback.seconds >= travel) playback.opening.sample(playback.seconds - travel, positionDriver);
      else positionDriver();
      if (playback.seconds < end) invalidate();
      else if (!playback.finished) {
        playback.finished = true;
        if (panel.hinge.hoodProp) useVehicleStudioStore.getState().setPart("hood", preview.id !== CLOSE_BRZ_HOOD);
        if (view.brzHoodBusy) useCharacterPreviewStore.setState({ brzHoodBusy: false });
        if (fittedDoor && (panel.hinge.part === "door-left" || panel.hinge.part === "door-right")) {
          useVehicleStudioStore.getState().setPart(panel.hinge.part, !isDoorClosing(preview.id));
          useCharacterPreviewStore.setState({ brzDoorBusy: false, brzExiting: false });
        }
        if (enterSeat) useCharacterPreviewStore.setState({ insideCar: true, brzPassenger: enterPassenger, emote: null });
        if (doorOnly && playback.approach) useCharacterPreviewStore.setState({ brzDoorReady: true });
      }
      return;
    }
    if (current.cabin && (current.doorOnly !== doorOnly || (doorOnly && current.preview !== preview))) {
      leaveCabin(current, restSeconds);
    }
    if (heldProp.current) heldProp.current.visible = keepHeldProp(
      current.active?.getClip().name.split(" ")[0] ?? (preview !== current.preview ? preview?.id : null),
      driving || doorOnly || preview?.id === SIT_IN_CHAIR);
    if (cockpit && (garageStation || (previewPacks && view.cockpitAvailable && (view.insideCar || doorOnly))) && !victory) {
      if (!current.cabin) {
        current.active?.stop();
        current.active = null;
        current.release = null;
        current.idle.stop();
        current.clicked = null;
        current.preview = null;
        const approach = openDoorApproach.current;
        approach?.resumeAtDoor();
        if (approach) current.driveSeconds = GARAGE_ENTRY_START_SECONDS;
        current.cabin = cockpit(root, previewPacks, Boolean(approach), view.brzPassenger && view.insideCar);
        current.doorOnly = doorOnly;
        if (!current.cabin || (doorOnly && !current.cabin.hasDoor)) {
          leaveCabin(current, restSeconds);
          current.idle.reset().setEffectiveWeight(1).play();
          const error = "This driver could not be fitted to the selected vehicle.";
          if (garageStation) useGarageDrive.setState({ stage: "idle", error });
          else if (doorOnly) useCharacterPreviewStore.setState({ emote: null, cockpitError: error });
          else failCockpitPreview(error);
          return;
        }
        if (approach) useVehicleStudioStore.getState().setPart(approach.part, false);
      }
      if (preview !== current.preview) {
        current.preview = preview;
        const clip = COCKPIT_TAKES.find(take => take.id === preview?.id);
        current.take = clip ? { clip, seconds: 0 } : null;
      }
      if (doorOnly) {
        // Stop before entry begins so the actor opens the door and stays outside.
        current.driveSeconds = Math.min(current.driveSeconds + step, 1.2);
        current.cabin.sample(null, 0, sampleDriveOut(current.driveSeconds));
        if (current.driveSeconds < 1.2) invalidate();
        return;
      }
      const exitDoor = current.cabin.exitDoor;
      if (view.brzExiting && view.insideCar && exitDoor) {
        exitSeconds.current = Math.min(BRZ_EXIT_SECONDS, exitSeconds.current + step);
        current.cabin.sample(null, 0, undefined, sampleBrzExit(exitSeconds.current));
        if (exitSeconds.current < BRZ_EXIT_SECONDS) {
          invalidate();
          return;
        }
        // The last exit frame is the same exterior stance used to enter.
        // Release the cockpit without returning the actor to the parked pose.
        leaveCabin(current, restSeconds);
        openDoorApproach.current?.resumeAtDoor();
        exitDoor.angle = exitDoor.open;
        exitDoor.pivot.rotation[exitDoor.axis] = exitDoor.open;
        useVehicleStudioStore.getState().setPart(exitDoor.part, true);
        useCharacterPreviewStore.setState({ insideCar: false, brzPassenger: false, brzExitReady: false,
          emote: { id: view.brzPassenger ? CLOSE_PASSENGER_DOOR : CLOSE_DRIVER_DOOR } });
        return;
      }
      const fittedEntry = previewPacks && view.insideCar && Boolean(exitDoor?.interiorPull);
      const seatDuration = fittedEntry ? BRZ_ENTRY_SECONDS : GARAGE_ENTRY_DURATION;
      const enteringCharacter = previewPacks && current.cabin.hasDoor && current.driveSeconds < seatDuration;
      const take = current.take;
      if (take && !enteringCharacter) {
        take.seconds += step;
        if (take.seconds >= take.clip.duration) current.take = null;
      }
      const duration = drive.sequence === "entry" || enteringCharacter ? seatDuration : DRIVE_OUT_DURATION;
      const alreadyParked = current.driveSeconds >= duration && !take;
      if (driveOut && alreadyParked) return;
      const sampleEntry = fittedEntry && enteringCharacter ? sampleBrzEntry : sampleDriveOut;
      const drivePose = driveOut || enteringCharacter
        ? sampleEntry(current.driveSeconds = Math.min(current.driveSeconds + step, duration)) : undefined;
      const stage = drive.sequence === "entry" && current.driveSeconds >= GARAGE_ENTRY_DURATION ? "station" : drivePose?.stage;
      if (!previewPacks && stage && stage !== drive.stage) useGarageDrive.setState({ stage });
      current.cabin.sample(enteringCharacter ? null : current.take?.clip.id ?? null,
        current.take ? current.take.seconds / current.take.clip.duration : 0, drivePose);
      if (exitDoor && view.insideCar && current.driveSeconds >= seatDuration && !view.brzExitReady) {
        useCharacterPreviewStore.setState({ brzExitReady: true });
      }
      if (enteringCharacter && current.driveSeconds < seatDuration) invalidate();
      return;
    }
    leaveCabin(current, restSeconds);
    const take = dressing?.current;
    if (take && !preview && previewPacks && !bag && !victory && !view.insideCar) {
      if (current.preview !== take) {
        current.active?.stop();
        current.release = null;
        current.preview = take;
        const next = previewAction(root, current, take, { previewPacks, bag });
        current.active = next?.reset().play() ?? null;
      }
      const action = current.active;
      if (action) {
        // Rig replacement requires a new binding, never a restart from frame 0.
        action.time = action.getClip().duration * take.progress;
        const weight = MathUtils.smoothstep(Math.min(take.progress, 1 - take.progress), 0, .14);
        action.setEffectiveWeight(weight);
        current.idle.setEffectiveWeight(1 - weight);
        current.mixer.update(0);
        return;
      }
    }
    const inspectingFace = previewPacks && (view.camera === "Face" || view.camera === "Selected item"
      || view.camera === "Hair" || view.camera === "Eyes" || view.camera === "Makeup") && !preview;
    if (inspectingFace) {
      current.active?.stop();
      current.active = null;
      current.release = null;
      current.rest = restSeconds;
      current.idle.setEffectiveWeight(1);
    }
    const sequence = previewPacks ? view.emote?.sequence : undefined;
    let continueFromHold = false;
    if (!victory && preview !== current.preview && current.active) {
      // A matching held pose is already the first frame of the next sequence.
      const heldPose = current.preview?.sequence?.to ?? current.preview?.id;
      continueFromHold = Boolean(sequence && sequence.from === heldPose && !current.release
        && current.active.clampWhenFinished && current.active.paused);
      if (continueFromHold) {
        current.active.stop();
        current.active = null;
      } else current.release ??= { elapsed: 0, weight: current.active.getEffectiveWeight() };
    }
    if (!victory && preview !== current.preview && !current.active) {
      current.preview = preview;
      // One composed take per mixer. Replacing it avoids caching every combination.
      for (const id of [POSE_SEQUENCE_ID, CREATED_EMOTE_ID, SIT_IN_CHAIR]) {
        const previous = current.actions.get(id);
        if (previous) {
          current.mixer.uncacheAction(previous.getClip());
          current.actions.delete(id);
        }
      }
      const nextFit = JSON.stringify([mirrorFit, leanFit]);
      if (nextFit !== contextFit.current) {
        for (const id of [...MIRROR_MAKEUP_EMOTES.map(item => item.id), GARAGE_LEAN_ID]) {
          const previous = current.actions.get(id);
          if (previous) { previous.stop(); current.mixer.uncacheAction(previous.getClip()); current.actions.delete(id); }
        }
        contextFit.current = nextFit;
      }
      const action = preview ? previewAction(root, current, preview, { previewPacks, bag, leanFit, mirrorFit, chair: chairSeat.current ?? undefined }) : undefined;
      if (action === null) {
        useCharacterPreviewStore.setState({ emote: null, cockpitError: "A chair is unavailable for this driver." });
        current.idle.reset().play();
        return;
      }
      if (action) {
        const weight = continueFromHold ? 1 : 0;
        current.active = action.reset().setEffectiveWeight(weight).play();
        if (continueFromHold) current.active.time = POSE_START_HOLD_SECONDS;
        current.idle.setEffectiveWeight(1 - weight);
      }
    }
    if (current.active) {
      const { active, release } = current;
      const duration = active.getClip().duration;
      const time = active.time + step;
      if (view.loopEmote && previewPacks && preview && preview === current.preview && !active.clampWhenFinished && !release && time >= duration) {
        active.reset().setEffectiveWeight(0).play();
        current.idle.setEffectiveWeight(1);
        return;
      }
      if (release) release.elapsed += step;
      if ((!active.clampWhenFinished && time >= duration) || (release && release.elapsed >= FADE_SECONDS)) {
        active.stop();
        current.active = null;
        current.release = null;
        current.rest = restSeconds;
        current.idle.setEffectiveWeight(1);
        if (current.clicked === current.preview) current.clicked = null;
        victory?.onFinish();
      } else {
        const clipWeight = MathUtils.smoothstep(active.clampWhenFinished ? time : Math.min(time, duration - time), 0, FADE_SECONDS);
        const weight = release ? Math.min(clipWeight, release.weight * (1 - MathUtils.smoothstep(release.elapsed, 0, FADE_SECONDS))) : clipWeight;
        active.setEffectiveWeight(weight);
        current.idle.setEffectiveWeight(1 - weight);
      }
    } else if (!selection && !victory && !inspectingFace && (!previewPacks || view.automaticEmotes)) {
      current.rest -= step;
      if (current.rest <= 0) {
        const action = current.automatic[current.next];
        current.next = (current.next + 1) % current.automatic.length;
        current.active = action.reset().setEffectiveWeight(0).play();
      }
    }
    current.mixer.update(step);
    current.fitFlag?.();
  }

  if (chairRequested) chairShown.current = true;
  return <group>
    {previewPacks && <InteractionChair visible={chairRequested || chairShown.current} seatRef={chairSeat} />}
    <primitive object={root} dispose={null} onClick={(event: import("@react-three/fiber").ThreeEvent<MouseEvent>) => {
      if (selection || paused || victory || reducedMotion || !player.current || player.current.cabin || useCharacterPreviewStore.getState().brzExiting
        || event.delta > 3 || performance.now() < useFittingTurnStore.getState().suppressClickUntil) return;
      event.stopPropagation();
      const id = personalityEmote(personality, lastInteraction.current);
      lastInteraction.current = id;
      if (previewPacks) useCharacterPreviewStore.setState({ emote: { id }, playbackPaused: false });
      else player.current.clicked = { id };
      invalidate();
    }} />
    {bag && <group ref={heldProp}><DriverBag driver={root} colors={bagColors} /></group>}
  </group>;
}
