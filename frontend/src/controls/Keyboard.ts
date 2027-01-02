import { workBinding } from "../vehicles/workControls";
import { passengerBus } from "../game/social/busSeat";
import { useDriverCockpit } from "../vehicles/cockpit/cockpitProjection";
import { closeBrzFocus, toggleBrzMap } from "../vehicles/cockpit/brzFocus";
import { activeConstructionVehicle, equipmentBinding, equipmentBindings } from "../vehicles/construction";
import { useMotionView } from "../store/session/networkViews";
import { openTactical } from "../ui/Tactical/tacticalStore";
import { useGarageParking } from "../game/preview/garageParkingStore";
import { cancelBoarding, hubMode, interactInHub, jumpInHub, releaseHubMove, setHubClimb, setHubMove } from "../game/hub/hubControls";
import { hubTransitionLocked, useHubTransitionStore } from "../game/hub/hubTransitionStore";
import { cancelHubConversation } from "../game/hub/hubQuestClient";
import {requestTankBarrage} from "../combat/tankBarrage";
import {useSocialStore} from '../store/social/socialStore';
import {isMatchMode} from '../store/alpha/alphaStore';
import {requestNearestRevive,isMechanicPlayer} from '../combat/reviveTargets';
import {isGuardDpsPlayer,requestGuardBoost,isTankBarrierPlayer,requestTankBarrier,requestDiveShield,isDiveShieldPlayer} from '../combat/guardBoost';
import {setScoreboardHeld,useScoreboardStore} from "../store/hud/scoreboardStore";
import {cycleHealthBarMode,HEALTH_BAR_LABELS} from "../store/preferences/healthVisibility";
import {useChatStore} from "../store/chat/chatStore";
import {useTextKeyboardStore} from "../store/text/keyboardStore";
import {DRIVING_ACTIONS} from '../store/preferences/keyBindings';
import {combatIntent} from '../combat/combatStore';
import {cycleTankWeapon,toggleTankScope,setWeaponHeld,releaseWeaponSource} from '../combat/turretControls';
import {
  leaveInspection,
  enterInspection,
} from "../store/presentation/inspectionActions";
import { useGameStore } from "../store/presentation/gameStore";
import { useEffect } from "react";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useInputStore } from "../store/input/inputStore";
import { isDrivingScreen, useUIStore } from "../store/menus/uiStore";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import {
  VehicleFlags,
  PlayerFlags,
  hasFlag,
} from "../store/input/protocol/inputMasks";
import { useNetworkStore } from "../store/session/networkStore";
import { useVehicleConfigStore } from "../store/session/vehicleConfigStore";
import { cockpitStatus, unpackCockpit } from "../store/input/protocol/cockpitMasks";
import { stepManualGear } from "./drivetrainActions";
import { activateBusAction, activateWaterReturn, cycleDrivingCamera } from "./drivingCamera";
import {
  canDrive,
  canNavigateMenu,
  isTypingTarget,
  routeMenuAction,
  menuActionForKey,
} from "./inputRouting";
import { togglePerformanceCapture } from "../performance/captureActions";
import {
  performanceOverlayHasFocus,
  closePerformanceOverlay,
  togglePerformanceDetails,
  usePerformanceOverlayStore,
} from "../performance/performanceOverlayStore";

const VEHICLE_TOGGLES: Record<string, number> = {
  KeyE: VehicleFlags.ENGINE_ON,
  KeyZ: VehicleFlags.BLINKER_LEFT,
  KeyX: VehicleFlags.BLINKER_RIGHT,
  KeyQ: VehicleFlags.ABS,
  KeyT: VehicleFlags.TCS,
};
const PLAYER_TOGGLES: Record<string, number> = {
  KeyY: PlayerFlags.DYNO,
};

export function Keyboard() {
  useEffect(() => {
    const keys = new Set<string>();
    const footKeys = new Set<string>();
    const updateFoot = () => {
      const held = (...names: string[]) => Number(names.some(name => footKeys.has(name)));
      setHubMove("keyboard", held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft"),
        held("KeyW", "ArrowUp") - held("KeyS", "ArrowDown"), Boolean(held("ShiftLeft", "ShiftRight")));
      setHubClimb("keyboard",footKeys.has("Space"));
    };
    let focused = document.hasFocus();
    let fireKey:string|null=null;
    let secondaryFireKey:string|null=null;
    let resetTimer: number | null = null;
    let tractionHold: number | null = null;
    const release = () => {
      footKeys.clear();
      releaseHubMove("keyboard");
      useScoreboardStore.getState().close();
      releaseWeaponSource("keyboard");
      combatIntent.keyboardRam=false;combatIntent.keyboardFire=false;fireKey=null;secondaryFireKey=null;
      keys.clear();
      if (tractionHold !== null) window.clearTimeout(tractionHold);
      tractionHold = null;
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      resetTimer = null;
      useInputStore.getState().releaseInputSource("keyboard");
    };
    const updateAxes = () => {
      const bindings = usePreferencesStore.getState().bindings;
      useInputStore.getState().setAnalogFromSource("keyboard", {
        throttle:
          Number(keys.has(bindings.forward)) -
          Number(keys.has(bindings.reverse)),
        steer:
          Number(keys.has(bindings.right)) - Number(keys.has(bindings.left)),
        brake: Number(keys.has(bindings.brake)),
        handbrake: Number(keys.has(bindings.handbrake)),
      });
    };
    const isAnalogKey=(code:string)=>DRIVING_ACTIONS.some(a=>usePreferencesStore.getState().bindings[a]===code);
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        !focused ||
        document.visibilityState === "hidden" ||
        isTypingTarget(event.target)
      )
        return;
      const ui = useUIStore.getState();
      if(ui.overlay==="tactical" || ui.overlay==="phone") {
        if(event.ctrlKey||event.metaKey||event.altKey)return;
        // The dialog traps Tab only at its boundaries. Interior Tab presses
        // still need the browser's native focus movement.
        if(event.code==="Tab"||event.key==="Tab")return;
        event.preventDefault();release();
        if (event.shiftKey && ((ui.overlay === "tactical" && event.code === "KeyC") ||
            (ui.overlay === "phone" && event.code === "KeyP"))) { ui.closeOverlay(); return; }
        const action=menuActionForKey(event);if(action)routeMenuAction(action);
        return;
      }
      if(event.code==="KeyC"&&event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&canDrive()){
        if(openTactical()){event.preventDefault();release();return;}
      }
      if (ui.screen === "main" && useGarageParking.getState().departurePhase) {
        if (event.code === "Escape") useGarageParking.getState().cancelDeparture();
        if (!event.ctrlKey && !event.metaKey && !event.altKey) event.preventDefault();
        return;
      }
      if (event.code === "KeyF" && ui.screen === "main" && !ui.overlay && !ui.isModeLoading &&
          !performanceOverlayHasFocus() && !event.altKey && !event.metaKey && !event.ctrlKey) {
        const drive = document.querySelector<HTMLElement>('[data-garage-drive-start]:not([aria-disabled="true"])');
        if (drive) { event.preventDefault(); drive.click(); return; }
      }
      if (event.code === "KeyP" && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey &&
          ui.screen === "sandbox" && !ui.isModeLoading && !performanceOverlayHasFocus() && !useTextKeyboardStore.getState().session &&
          ui.overlay === null && canDrive()) {
        event.preventDefault(); release(); ui.setOverlay("phone");
        return;
      }
      if ((event.code === "Equal" || event.code === "NumpadAdd") &&
          !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey &&
          ui.screen === "sandbox" && ui.overlay === null && !performanceOverlayHasFocus() &&
          useGameStore.getState().camera === "FIRST_PERSON" && useDriverCockpit.getState().active &&
          useDriverCockpit.getState().console && canDrive() && toggleBrzMap()) {
        event.preventDefault();
        return;
      }
      if(event.code==="KeyM" && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey &&
          ui.screen==="sandbox" && !ui.isModeLoading && !useGameStore.getState().editor &&
          !performanceOverlayHasFocus() &&
          !useTextKeyboardStore.getState().session && (ui.overlay===null || ui.overlay==="survey_map")) {
        event.preventDefault(); release();
        if(ui.overlay==="survey_map")ui.closeOverlay(); else ui.setOverlay("survey_map");
        return;
      }
      if(event.code==='KeyL' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey &&
        ui.screen==='sandbox' && !ui.isModeLoading &&
        !useTextKeyboardStore.getState().session && (ui.overlay==='missions'||(ui.overlay===null&&canDrive()))){
        event.preventDefault();release();
        if(ui.overlay==='missions')ui.backToParentMenu();else ui.setOverlay('missions');
        return;
      }
      if (event.code === "F9" && (
        ui.screen === "world_builder" ||
        (ui.screen === "sandbox" && !ui.isModeLoading &&
          !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey)
      )) {
        event.preventDefault();
        release();
        const close = ui.screen === "world_builder" || ui.overlay === "world_builder";
        if (close || ui.overlay === null || ui.overlay === "pause" || ui.overlay === "debug_menu") {
          // Editor actions pull in collision meshes. Load them only for an editor command.
          void import("../worldBuilder/state/builderActions").then(async actions => {
            const current = useUIStore.getState();
            if (!focused || document.hidden || current.screen !== ui.screen || current.overlay !== ui.overlay ||
                current.isModeLoading !== ui.isModeLoading) return;
            if (close) await actions.closeWorldBuilder();
            else await actions.openWorldBuilder();
          }).catch(error => console.error("Could not load world editor controls", error));
        }
        return;
      }
      if (event.code === "KeyR" && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey &&
          activateWaterReturn()) {
        event.preventDefault();
        return;
      }
      if ((event.code === "KeyC" || event.code === "F6") &&
          !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey &&
          cycleDrivingCamera()) {
        event.preventDefault();
        return;
      }
      if (event.code === "F7" && ui.screen === "sandbox" &&
          ui.overlay === null && !ui.isModeLoading) {
        event.preventDefault();
        release();
        if (useGameStore.getState().editor) leaveInspection();
        else enterInspection();
        return;
      }
      if (
        event.code === "Escape" &&
        useGameStore.getState().editor &&
        ui.overlay === null
      ) {
        event.preventDefault();
        release();
        leaveInspection();
        return;
      }
      if (
        event.code === "F4" &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey &&
        isDrivingScreen(ui.screen) &&
        !ui.isModeLoading
      ) {
        event.preventDefault();
        release();
        if (ui.overlay === "cockpit") ui.closeOverlay();
        else if (ui.overlay === null || ui.overlay === "pause")
          ui.openCockpit();
        return;
      }
      if (
        event.code === "F3" &&
        event.shiftKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        ui.screen === "sandbox" &&
        ui.overlay === null &&
        !ui.isModeLoading
      ) {
        event.preventDefault();
        release();
        togglePerformanceDetails();
        return;
      }
      if (
        (event.code === "F2" || event.code === "F3") &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey &&
        isDrivingScreen(ui.screen) &&
        !ui.isModeLoading
      ) {
        event.preventDefault();
        if (event.code === "F2") ui.toggleDebugMenu();
        else {
          const settings = useRenderSettingsStore.getState();
          if (settings.overlay) closePerformanceOverlay();
          else settings.update({ overlay: true });
        }
        return;
      }
      if (
        event.code === "KeyH" &&
        isDrivingScreen(ui.screen) &&
        !ui.isModeLoading
      ) {
        if (event.shiftKey && canDrive()) {
          event.preventDefault();
          useInputStore.getState().toggleVehicleFlag(VehicleFlags.HAZARDS);
          return;
        }
        if (
          !event.shiftKey &&
          (ui.overlay === null || ui.overlay === "pause" || ui.overlay === "team_lineup")
        ) {
          event.preventDefault();
          release();
          ui.openVehicleSelection();
          return;
        }
      }
      // Focused menu buttons consume activation before this listener. Menu
      // actions always stay separate from driving controls.
      if (
        ui.screen === "sandbox" &&
        ui.overlay === null &&
        !ui.isModeLoading &&
        event.code === "F8" &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey
      ) {
        event.preventDefault();
        togglePerformanceCapture();
        return;
      }
      // Display policy remains adjustable during the defeated countdown. It
      // never takes a driving key, steals text input or edits combat state.
      if (event.code === usePreferencesStore.getState().bindings.healthBars &&
          !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey &&
          isDrivingScreen(ui.screen) && ui.overlay === null && !ui.isModeLoading && !useTextKeyboardStore.getState().session &&
          !useGameStore.getState().editor && !performanceOverlayHasFocus()) {
        const network=useNetworkStore.getState(),age=performance.now()-(network.snapshot?.received_at_ms??-Infinity);
        if(network.connected && network.getMe() && age>=0 && age<1000){
          event.preventDefault();
          const prefs=usePreferencesStore.getState(),next=cycleHealthBarMode(prefs.healthBars);
          prefs.update({healthBars:next});useChatStore.getState().notify(`Health bars: ${HEALTH_BAR_LABELS[next]}`);
        }
        return;
      }
      if (!canDrive()) {
        release();
        if (!canNavigateMenu())
          return;
        const action = menuActionForKey(event);
        if (action) {
          event.preventDefault();
          routeMenuAction(action);
        }
        return;
      }
      if ((event.code === "KeyF" || event.code === "KeyG") && !event.repeat &&
          !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey &&
          activateBusAction(event.code === "KeyF" ? "pose" : "leave")) {
        event.preventDefault();
        return;
      }
      if (event.code !== "Escape" && passengerBus(useNetworkStore.getState())) {
        release();
        return;
      }
      const mode = hubMode();
      if (hubTransitionLocked()) {
        if (!event.repeat && ["Escape", "KeyF", "KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code) && cancelBoarding()) {
          event.preventDefault(); return;
        }
        if (event.code !== "Escape") { release(); event.preventDefault(); return; }
      }
      if (mode === "foot" && event.code === "Escape" && cancelHubConversation()) {
        event.preventDefault();
        return;
      }
      if (mode && event.code === "KeyF" && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        if (!event.repeat) interactInHub();
        return;
      }
      if (mode === "foot" && event.code !== "Escape") {
        if (event.code === "Space") {
          footKeys.add("Space");
          if (!event.repeat) jumpInHub();
          updateFoot();
        }
        else if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight", "ShiftLeft", "ShiftRight"].includes(event.code)) {
          footKeys.add(event.code);
          updateFoot();
        } else return;
        event.preventDefault();
        return;
      }
      const store = useInputStore.getState();
      const network = useNetworkStore.getState();
      const activeEquipment = activeConstructionVehicle(network.snapshot?.construction?.equipment, network.playerId, network.getMe()?.vehicle_id);
      const equipmentKey = equipmentBinding(activeEquipment, event.code) ??
        (network.connected && ui.screen === "sandbox" && !isAnalogKey(event.code)
          ? workBinding(network.getMe(), event.code) : undefined);
      if (equipmentKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        if (!event.repeat) store.setHeldPlayerFlag("keyboard", equipmentKey.flag, true);
        return;
      }
      const combatKeys=usePreferencesStore.getState().bindings;
      // Use the same enabled control as touch. Saved bindings take priority.
      if (/^Digit[567]$/.test(event.code) && ui.screen === "sandbox" && network.connected &&
          !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey &&
          !Object.values(combatKeys).includes(event.code)) {
        const action = document.querySelector<HTMLButtonElement>(`[data-semi-key="${event.code}"]:enabled`);
        if (action) { event.preventDefault(); if (!event.repeat) action.click(); return; }
      }
      if(event.code===combatKeys.ultimate){if(!event.repeat)void requestTankBarrage();event.preventDefault();return;}
      if(event.code===combatKeys.headlights && !event.ctrlKey && !event.altKey && !event.metaKey){event.preventDefault();store.toggleVehicleFlag(VehicleFlags.HEADLIGHTS);return;}
      if(event.code===combatKeys.revive&&isMechanicPlayer()){event.preventDefault();void requestNearestRevive();return;}
      if(event.code===combatKeys.barrier&&isDiveShieldPlayer()){event.preventDefault();if(!event.repeat)void requestDiveShield();return;}
      if(event.code===combatKeys.barrier&&isTankBarrierPlayer()){event.preventDefault();if(!event.repeat)void requestTankBarrier();return;}
      if(combatIntent.enabled&&event.code===combatKeys.scope){if(!event.repeat)toggleTankScope();event.preventDefault();return;}
      if((combatIntent.enabled||isMechanicPlayer())&&event.code===combatKeys.fire){
        if(useNetworkStore.getState().getMe()?.vehicle_id==='tank')setWeaponHeld('keyboard','primary',true);
        else combatIntent.keyboardFire=true;
        fireKey=event.code;event.preventDefault();return;
      }
      if(combatIntent.enabled&&event.code===combatKeys.secondaryFire&&useNetworkStore.getState().getMe()?.vehicle_id==='tank'){
        setWeaponHeld('keyboard','secondary',true);secondaryFireKey=event.code;event.preventDefault();return;
      }
      if(combatIntent.enabled&&event.code===combatKeys.nextWeapon){cycleTankWeapon(1);event.preventDefault();return;}
      if(combatIntent.enabled&&event.code===combatKeys.previousWeapon){cycleTankWeapon(-1);event.preventDefault();return;}
      if (event.code === "Escape") {
        event.preventDefault();
        if (!closeBrzFocus()) ui.togglePauseMenu();
        return;
      }
      keys.add(event.code);
      if (isAnalogKey(event.code)) {
        event.preventDefault();
        updateAxes();
      } else if (event.code === "PageUp" || event.code === "PageDown") {
        event.preventDefault();
        stepManualGear(event.code === "PageUp" ? 1 : -1);
      } else if (event.code === "KeyT") {
        // Shortcuts use the raw confirmed packet even when every HUD is hidden.
        const network = useNetworkStore.getState(),
          confirmed = network.getMe();
        const version =
          useVehicleConfigStore.getState().byPlayer[network.playerId]
            ?.cockpitVersion ?? 0;
        const age =
          performance.now() - (network.snapshot?.received_at_ms ?? -Infinity);
        if (
          network.connected &&
          confirmed &&
          age >= 0 &&
          age < 500 &&
          version >= 2
        ) {
          if (cockpitStatus(confirmed.cockpit_mask ?? null).tractionLatchedOff || unpackCockpit(confirmed.cockpit_mask).assist === 3) return;
          const enabled = hasFlag(confirmed.vehicle_mask, VehicleFlags.TCS);
          store.setAssist(
            unpackCockpit(confirmed.cockpit_mask).assist === 1
              ? 1
              : enabled
                ? 2
                : 0,
            !enabled,
          );
          tractionHold = window.setTimeout(() => {
            tractionHold = null;
            const current = useNetworkStore.getState(), me = current.getMe();
            const age = performance.now() - (current.snapshot?.received_at_ms ?? -Infinity);
            if (keys.has("KeyT") && canDrive() && current.connected && me && age >= 0 && age < 500 && Math.abs(me.speed ?? Infinity) <= 0.5)
              useInputStore.getState().setAssist(3, false);
          }, 3100);
        } else store.toggleVehicleFlag(VehicleFlags.TCS);
      } else if (VEHICLE_TOGGLES[event.code] !== undefined)
        store.toggleVehicleFlag(VEHICLE_TOGGLES[event.code]);
      else if (PLAYER_TOGGLES[event.code] !== undefined)
        store.togglePlayerFlag(PLAYER_TOGGLES[event.code]);
      else if (event.code === "ShiftLeft"){
        if(useNetworkStore.getState().getMe()?.vehicle_id==='tank'&&combatIntent.enabled)combatIntent.keyboardRam=true;
        else if(isGuardDpsPlayer()){if(!event.repeat)void requestGuardBoost();}
        else store.setHeldVehicleFlag("keyboard", VehicleFlags.BOOST, true);
      }
      else if (event.code === "KeyN")
        store.setHeldPlayerFlag("keyboard", PlayerFlags.HONK, true);
      else if (event.code === "KeyR") {
        if (resetTimer !== null) window.clearTimeout(resetTimer);
        store.setHeldPlayerFlag("keyboard", PlayerFlags.RESET, true);
        resetTimer = window.setTimeout(() => {
          resetTimer = null;
          useInputStore
            .getState()
            .setHeldPlayerFlag("keyboard", PlayerFlags.RESET, false);
        }, 100);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const equipmentKey = equipmentBindings.find(binding => binding.code === event.code);
      if (equipmentKey) useInputStore.getState().setHeldPlayerFlag("keyboard", equipmentKey.flag, false);
      if (footKeys.delete(event.code)) updateFoot();
      if(event.code===fireKey){setWeaponHeld('keyboard','primary',false);combatIntent.keyboardFire=false;fireKey=null;}
      if(event.code===secondaryFireKey){setWeaponHeld('keyboard','secondary',false);secondaryFireKey=null;}
      // Release a key even if focus moved into an input after its keydown.
      if (event.code === "KeyT" && tractionHold !== null) { window.clearTimeout(tractionHold); tractionHold = null; }
      const owned = keys.delete(event.code);
      if (owned && isAnalogKey(event.code)) updateAxes();
      if(event.code === "ShiftLeft")combatIntent.keyboardRam=false;
      if (event.code === "ShiftLeft")
        useInputStore
          .getState()
          .setHeldVehicleFlag("keyboard", VehicleFlags.BOOST, false);
      if (event.code === "KeyN")
        useInputStore
          .getState()
          .setHeldPlayerFlag("keyboard", PlayerFlags.HONK, false);
    };
    const onBlur = () => {
      focused = false;
      release();
    };
    // A HUD button may still have focus from Tab or a restored browser focus.
    // Brake (or on-foot jump) owns Space before native button activation.
    const hudBrakeTarget = (event: KeyboardEvent) => {
      if (!(event.target instanceof HTMLElement) || isTypingTarget(event.target) || !canDrive()) return false;
      if (hubMode() === "foot") return event.code === "Space" && Boolean(event.target.closest(".hub-actions"));
      return event.code === usePreferencesStore.getState().bindings.brake &&
        Boolean(event.target.closest(".driving-hud, [data-driving-controls]"));
    };
    const onHudBrakeDown = (event: KeyboardEvent) => {
      if (hudBrakeTarget(event)) {
        onKeyDown(event);
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const onHudBrakeUp = (event: KeyboardEvent) => {
      if (hudBrakeTarget(event)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const onFocus = () => {
      focused = true;
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") release();
    };
    const onFocusIn = (event: FocusEvent) => {
      if (isTypingTarget(event.target)) release();
    };
    const releaseIfBlocked = () => {
      if (!canDrive()) release();
    };
    // Clear physical key state at the transition, not on the next key press.
    const unsubscribeGame = useGameStore.subscribe(releaseIfBlocked);
    const unsubscribeUI = useUIStore.subscribe(releaseIfBlocked);
    const unsubscribeNetwork=useMotionView.subscribe((state,previous)=>{
      if((!state.connected&&previous.connected)||state.playerId!==previous.playerId||
        (state.snapshot?.match_state?.phase==='ended'&&previous.snapshot?.match_state?.phase!=='ended'))release();
    });
    const unsubscribeHubTransition = useHubTransitionStore.subscribe(() => {
      if (hubTransitionLocked()) release();
    });
    const unsubscribePerformance = usePerformanceOverlayStore.subscribe(
      (state, previous) => {
        if (state.focused !== previous.focused) release();
      },
    );
    const blockTab = (event: KeyboardEvent) => {
      if (event.code === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey) {
        // Tab is consumed in capture, before the normal keydown handler. This
        // passive hold never takes steering ownership or opens a modal menu.
        const ui=useUIStore.getState(),network=useNetworkStore.getState();
        // Tactical's foreground dialog owns native Tab and its focus trap;
        // its keys must not be captured by the passive world scoreboard.
        if(ui.overlay==="tactical" || ui.overlay==="phone")return;
        const age=performance.now()-(network.snapshot?.received_at_ms??-Infinity);
        const active=useSocialStore.getState().view?.alpha?.active;
        const choosing=!!active && isMatchMode(active.mode) && (ui.screen==='hero_select' && ui.overlay===null || ui.screen==='sandbox' && ui.overlay==='vehicle_select');
        if(!event.defaultPrevented && !event.shiftKey && !event.repeat && focused &&
           document.visibilityState!=='hidden' && !isTypingTarget(event.target) &&
           !ui.isModeLoading && !useTextKeyboardStore.getState().session &&
           !useGameStore.getState().editor && !performanceOverlayHasFocus() &&
           network.connected && (choosing || (ui.screen==='sandbox' && ui.overlay===null && network.getMe() && age>=0 && age<1000))) {
          if (choosing) useScoreboardStore.getState().setView('table');
          setScoreboardHeld(true);
        }
        event.preventDefault(); event.stopPropagation();
      }
    };
    // Capture release even if focus moved into chat or a component consumes it.
    const releaseTab=(event:KeyboardEvent)=>{if(event.code==='Tab')setScoreboardHeld(false);};
    window.addEventListener("keydown", blockTab, true);
    window.addEventListener("keyup", releaseTab, true);
    window.addEventListener("keydown", onKeyDown);
    // A physical release belongs to the handler that accepted its keydown,
    // even when a focused HUD/menu descendant consumes the bubbling keyup.
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("keydown", onHudBrakeDown, true);
    window.addEventListener("keyup", onHudBrakeUp, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      focused = false;
      window.removeEventListener("keydown", blockTab, true);
      window.removeEventListener("keyup", releaseTab, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("keydown", onHudBrakeDown, true);
      window.removeEventListener("keyup", onHudBrakeUp, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("focusin", onFocusIn);
      unsubscribeGame();
      unsubscribeUI();
      unsubscribeNetwork();
      unsubscribeHubTransition();
      unsubscribePerformance();
      release();
    };
  }, []);
  return null;
}
