import { passengerBus } from "../game/social/busSeat";
import { activeMenuDevice, listenForMenuInput, reportMenuDevice } from "./activeMenuDevice";
import { createMenuDirections, menuNeutral } from "./menuDirections";
import { setWalkInput } from "../game/preview/garageWalkInput";
import { readRosterSticks, releaseRosterSticks } from "../game/preview/rosterStickControls";
import {barrageReady, requestTankBarrage} from "../combat/tankBarrage";
import { cancelBoarding, hubMode, interactInHub, jumpInHub, releaseHubMove, setHubClimb, setHubMove, toggleHubRun, turnHubCamera } from "../game/hub/hubControls";
import { hubTransitionLocked, useHubTransitionStore } from "../game/hub/hubTransitionStore";
import { cancelHubConversation } from "../game/hub/hubQuestClient";
import {requestNearestRevive,isMechanicPlayer} from '../combat/reviveTargets';
import {isGuardDpsPlayer,requestGuardBoost,requestTankBarrier,requestDiveShield,isDiveShieldPlayer} from '../combat/guardBoost';
import {useScoreboardStore} from "../store/hud/scoreboardStore";
import { setParkingInput, useGarageParking } from "../game/preview/garageParkingStore";
import {activeBoatPropulsion} from "../vehicles/activeBoatPropulsion";
import {controllerDrive} from "./controllerDrive";
import { activateBusAction, activateWaterReturn, cycleDrivingCamera } from "./drivingCamera";
import { canControlRecoveryCamera, releaseRecoveryOrbitInput, setRecoveryOrbitInput,
  useRecoveryCameraStore } from "../components/camera/recoveryCamera";
import {unpackCockpit} from "../store/input/protocol/cockpitMasks";
import {useNetworkStore} from '../store/session/networkStore';
import {toggleTankScope,resetTurretOrientation,cycleTankWeapon,toggleTurretOrientationLock,setWeaponHeld,releaseWeaponSource} from '../combat/turretControls';
import { aimCombat, combatIntent, useCombatStore } from "../combat/combatStore";
import { useGameStore } from "../store/presentation/gameStore";
import { useSelectionStore } from "../store/selection/selectionStore";
import { leaveInspection } from "../store/presentation/inspectionActions";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useTextKeyboardStore } from "../store/text/keyboardStore";
import { useEffect } from "react";
import { useInputStore } from "../store/input/inputStore";
import { useUIStore } from "../store/menus/uiStore";
import { VehicleFlags, PlayerFlags } from "../store/input/protocol/inputMasks";
import { openTactical } from "../ui/Tactical/tacticalStore";
import {
  canDrive,
  canNavigateMenu,
  welcomeUsesMenuStick,
  hasSecondaryMenuControls,
  isTypingTarget,
  routeMenuAction,
} from "./inputRouting";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { stepManualGear } from "./drivetrainActions";
import { calibratedSteering, controllerAxis as axis } from "./controllerAxes";
import { routePhysicalMenuPress } from "./physicalMenuPress";
import { consumePreviewWakeInput } from "./previewWakeInput";
import { togglePerformanceCapture } from "../performance/captureActions";
import {
  minimizePerformanceOverlay,
  performanceOverlayHasFocus,
  togglePerformanceDetails,
  usePerformanceOverlayStore,
} from "../performance/performanceOverlayStore";

function trigger(value = 0) {
  return Number.isFinite(value) && value > 0.05 ? Math.min(1, value) : 0;
}

export function GameController() {
  useEffect(() => {
    let frameId = 0;
    let focused = document.hasFocus();
    let secondaryFireArmed=true;
    let barragePressStarted: number | null = null;
    let lastSecondary=useCombatStore.getState().secondaryWeapon;
    let previousButtons: boolean[] = [];
    let movingStick = false;
    let padKey: string | null = null;
    let stickActive = false;
    let liveActivityActive = false;
    const stopTrackingMenuInput = listenForMenuInput();
    let armed = false;
    let recoverySession: unknown = null;
    let recoveryArmed = false;
    let onFoot = false;
    let footArmed = false;
    let footLookAt = 0;
    let menuArmed = true;
    let resetTimer: number | null = null;
    const menuDirections = createMenuDirections();
    let panelPressHeld = false;
    let heroMainHeld = false;
    const releaseHeroMain = (cancelled=true) => {
      if(!heroMainHeld)return;heroMainHeld=false;
      window.dispatchEvent(new CustomEvent("avenlab:hero-main-hold",{detail:{pressed:false,cancelled}}));
    };
    const releasePanelPress = (cancelled = true) => {
      releaseWeaponSource("gamepad");combatIntent.gamepadFire=false;combatIntent.gamepadRam=false;
      releaseHeroMain();
      if (!panelPressHeld) return;
      panelPressHeld = false;
      routePhysicalMenuPress(false, cancelled);
    };
    const release = (retainRecovery = false) => {
      releaseRecoveryOrbitInput();
      if (!retainRecovery) { recoverySession = null; recoveryArmed = false; }
      setParkingInput("controller");
      releaseHubMove("gamepad");
      footArmed = false;
      footLookAt = 0;
      barragePressStarted = null;
      releaseWeaponSource("gamepad");combatIntent.gamepadRam=false;combatIntent.gamepadFire=false;
      armed = false;
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      resetTimer = null;
      useInputStore.getState().releaseInputSource("gamepad");
    };
    const onBlur = () => {
      releaseRosterSticks();
      releasePanelPress();
      focused = false;
      menuArmed = false;
      release();
    };
    const onFocus = () => {
      focused = true;
      startPolling();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        releaseRosterSticks();
        releasePanelPress();
        menuArmed = false;
        release();
      } else {
        startPolling();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (isTypingTarget(event.target)) {
        releaseRosterSticks();
        releasePanelPress();
        menuArmed = false;
        release();
      }
    };
    const resetMenuInput = () => {
      releaseRosterSticks();
      releasePanelPress();
      const pads = Array.from(navigator.getGamepads?.() ?? []);
      const pad =
        pads.find(
          (item) => item?.connected && `${item.index}:${item.id}` === padKey,
        ) ?? pads.find((item) => item?.connected);
      menuArmed = !pad || menuNeutral(pad);
      menuDirections.reset();
    };
    const releaseIfBlocked = (
      state: ReturnType<typeof useUIStore.getState>,
      previous: ReturnType<typeof useUIStore.getState>,
    ) => {
      if (
        state.screen !== previous.screen ||
        state.overlay !== previous.overlay ||
        state.isModeLoading !== previous.isModeLoading
      )
        resetMenuInput();
      if (state.screen !== previous.screen || !canDrive()) release();
    };
    const resetForTransfer = () => {
      resetMenuInput();
      release();
    };
    const unsubscribeGame = useGameStore.subscribe((state, previous) => {
      if (state.editor !== previous.editor) resetForTransfer();
    });
    const unsubscribeSelection = useSelectionStore.subscribe((state, previous) => {
      // Catalog refreshes can move a map to a different index without a player selection.
      const changedMap = state.catalogRevision === previous.catalogRevision && state.mapIndex !== previous.mapIndex;
      if (changedMap || state.vehicleIndex !== previous.vehicleIndex) resetForTransfer();
    });
    const unsubscribeUI = useUIStore.subscribe(releaseIfBlocked);
    const unsubscribeHubTransition = useHubTransitionStore.subscribe(() => {
      if (hubTransitionLocked()) release();
    });
    const unsubscribePerformance = usePerformanceOverlayStore.subscribe(
      (state, previous) => {
        if (state.focused !== previous.focused) {
          resetMenuInput();
          release();
        }
      },
    );

    function startPolling() {
      if (!frameId && !document.hidden) frameId = requestAnimationFrame(poll);
    }
    function poll() {
      frameId = 0;
      if (document.hidden) return;
      // A connected controller can occupy any slot. Keep the selected one
      // until it disconnects, then release only its device's intent.
      const pads = Array.from(navigator.getGamepads?.() ?? []);
      const pad =
        pads.find(
          (item) => item?.connected && `${item.index}:${item.id}` === padKey,
        ) ?? pads.find((item) => item?.connected);
      if (!pad) {
        releaseRosterSticks();
        releasePanelPress();
        if (padKey !== null) {
          release();
          if (activeMenuDevice.getState() === "controller") reportMenuDevice(null);
        }
        stickActive = false;
        liveActivityActive = false;
        padKey = null;
        previousButtons = [];
        movingStick = false;
        return;
      }
      // Touch-only menus sleep until a controller connects or the window returns.
      startPolling();
      const buttons = pad.buttons.map((button) => button.pressed);
      const nextKey = `${pad.index}:${pad.id}`;
      if (nextKey !== padKey) {
        releasePanelPress();
        release();
        padKey = nextKey;
        previousButtons = buttons;
        menuArmed = menuNeutral(pad);
      }
      const pressed = (index: number) => buttons[index] === true;
      const edges = buttons.map(
        (_, index) => pressed(index) && !previousButtons[index],
      );
      // Record every button every poll, including while menus/focus block driving.
      previousButtons = buttons;
      if (!focused || document.visibilityState === "hidden") {
        releasePanelPress();
        release();
        return;
      }
      if (consumePreviewWakeInput(pad)) {
        releaseRosterSticks();
        releasePanelPress();
        menuDirections.reset();
        return;
      }
      if (panelPressHeld && !pressed(0)) releasePanelPress(false);
      const ui = useUIStore.getState();
      const parking = useGarageParking.getState();
      const textOwnsPreview = isTypingTarget(document.activeElement) || Boolean(useTextKeyboardStore.getState().session);
      const liveInput = !textOwnsPreview && (canDrive() ||
        (ui.screen === "main" && !ui.overlay && !ui.isModeLoading &&
          parking.driving && !parking.joining && !parking.departurePhase));
      const analogActivity = pad.axes.some(value => Math.abs(value) >= (liveActivityActive ? .25 : .5)) ||
        [6, 7].some(index => (pad.buttons[index]?.value ?? 0) >= (liveActivityActive ? .1 : .15));
      if (liveInput && ((analogActivity && !liveActivityActive) || edges.some(Boolean)))
        reportMenuDevice("controller");
      liveActivityActive = liveInput && analogActivity;
      if (ui.screen === "main" && !ui.overlay && !ui.isModeLoading && !performanceOverlayHasFocus() && !textOwnsPreview) {
        if (parking.departurePhase) {
          if (edges[1]) parking.cancelDeparture();
          return;
        }
        if (parking.driving) {
          if (edges.some(Boolean)) reportMenuDevice("controller");
          if (parking.joining) return;
          if (edges[3]) { parking.park(); return; }
          if (edges[8] && !pressed(4) && !pressed(5)) parking.cycleCamera();
          if (edges[0] && parking.error) {
            document.querySelector<HTMLElement>("[data-garage-retry]")?.click();
            return;
          }
          const pedals = controllerDrive(trigger(pad.buttons[7]?.value), trigger(pad.buttons[6]?.value), 0, true);
          setParkingInput("controller", pedals.throttle, calibratedSteering(pad.axes[0], usePreferencesStore.getState()), Math.max(pedals.brake, Number(pressed(1))));
          return;
        }
        if (edges[3] && menuArmed && !useTextKeyboardStore.getState().session) {
          const undo = document.querySelector<HTMLElement>('[data-garage-undo] [role="button"]:not([aria-disabled="true"])');
          if (undo) { reportMenuDevice("controller"); undo.click(); return; }
        }
        if (edges[2] && menuArmed && !useTextKeyboardStore.getState().session) {
          const button = document.querySelector<HTMLElement>('[data-garage-drive-start]:not([aria-disabled="true"])');
          if (button) { reportMenuDevice("controller"); button.click(); return; }
        }
      }
      // Statistics is a passive overlay: ordinary driving continues beneath it.
      // Its B/Close action owns this edge, then requires neutral controls before
      // the same held button can become the driving handbrake again.
      const scoreboard=useScoreboardStore.getState();
      const scoreboardOpen=scoreboard.held||scoreboard.pinned;
      if(scoreboardOpen&&(edges[4]||edges[5])){
        scoreboard.setView(edges[4]?"composition":"table");releasePanelPress();release();return;
      }
      if(edges[1]&&scoreboardOpen){
        scoreboard.close();releasePanelPress();release();return;
      }
      // Team filters own triggers only in the composition view. Holding one
      // after a filter change cannot become throttle/reverse on the next poll.
      if(scoreboardOpen&&scoreboard.view==='composition'&&(pressed(6)||pressed(7))){
        if(edges[6]||edges[7])scoreboard.cycleTeamFilter(edges[6]?-1:1);
        releasePanelPress();release();return;
      }
      // Menu X and driving RB+View open the same chat without changing the
      // existing engine (X) or camera (View) actions during normal driving.
      const keyboardOpen = Boolean(useTextKeyboardStore.getState().session);
      if(!scoreboardOpen&&!keyboardOpen&&edges[8]&&pressed(4)&&pressed(5)&&canDrive()&&openTactical()){
        releasePanelPress();release();return;
      }
      if(ui.overlay==="tactical"&&edges[9]){releasePanelPress();release();ui.closeOverlay();return;}
      if(edges[2]&&(ui.overlay??ui.screen)==='social'&&!keyboardOpen&&!ui.isModeLoading&&menuArmed&&canNavigateMenu()&&!performanceOverlayHasFocus()&&!isTypingTarget(document.activeElement)){
        // A contextual X action shares the clickable footer control, including
        // its pending/offline guards. Held presses cannot repeat a refresh.
        releasePanelPress();release();
        document.querySelector<HTMLButtonElement>('[data-social-refresh]:not(:disabled)')?.click();
        return;
      }

      const heroHoldAllowed=ui.screen==="heroes"&&ui.overlay===null&&!ui.isModeLoading&&!keyboardOpen&&menuArmed&&canNavigateMenu()&&
        !performanceOverlayHasFocus()&&(!textOwnsPreview||document.activeElement?.matches(".preview-zoom-slider"));
      if(heroHoldAllowed&&!heroMainHeld&&!panelPressHeld&&(edges[3]||edges[8])){
        // Reuse the picker controls, including all visibility and availability guards.
        const button=document.querySelector<HTMLButtonElement>(edges[3]
          ? ".hero-workshop:not([inert]):not(.hero-workshop--hidden) [data-vehicle-favorite]:enabled"
          : "[data-vehicle-picker] .garage-hide-toggle:enabled");
        if(button){reportMenuDevice("controller");button.click();return;}
      }
      if(!heroHoldAllowed||!pressed(2))releaseHeroMain(!heroHoldAllowed);
      else if(edges[2]&&!heroMainHeld){heroMainHeld=true;window.dispatchEvent(new CustomEvent("avenlab:hero-main-hold",{detail:{pressed:true}}));}
      if(heroMainHeld){if(edges[1]){releaseHeroMain();routeMenuAction("back");}return;}

      if (
        !keyboardOpen &&
        !ui.isModeLoading &&
        ((edges[2] && ["mode_select", "hero_select"].includes(ui.screen)) ||
          (edges[8] &&
            pressed(5) &&
            ui.screen === "sandbox" &&
            ui.overlay === null &&
            !performanceOverlayHasFocus()))
      ) {
        release();
        window.dispatchEvent(new Event("avenlab:chat-toggle"));
        return;
      }
      if (
        !keyboardOpen &&
        edges[1] &&
        document.activeElement?.closest('.lobby-chat[data-expanded="true"]')
      ) {
        release();
        window.dispatchEvent(new Event("avenlab:chat-close"));
        return;
      }
      // Controller forms route A/D-pad to their focused fields. Their assisted
      // input opens our keyboard; physical typing remains a normal text edit.
      const typing =
        isTypingTarget(document.activeElement) &&
        !(
          document.activeElement instanceof HTMLElement &&
          (document.activeElement.closest("[data-controller-form]") ||
            (ui.overlay === "cockpit" && document.activeElement.matches(".cockpit-panel select")))
        );
      const recorderText =
        typing &&
        document.activeElement instanceof HTMLElement &&
        Boolean(document.activeElement.closest("[data-performance-overlay]"));
      if (
        useGameStore.getState().editor &&
        ui.overlay === null &&
        edges[1] &&
        !typing
      ) {
        release();
        leaveInspection();
        return;
      }
      if (
        edges[8] &&
        pressed(4) &&
        (canDrive() ||
          (useGameStore.getState().editor &&
            ui.screen === "sandbox" &&
            ui.overlay === null)) &&
        !typing
      ) {
        release();
        ui.openCockpit("console");
        return;
      }
      if (
        edges[8] &&
        !pressed(4) && !pressed(5) &&
        ui.screen === "sandbox" &&
        ui.overlay === null &&
        !ui.isModeLoading &&
        (performanceOverlayHasFocus() || recorderText)
      ) {
        release();
        togglePerformanceDetails();
        return;
      }
      // Keep polling after a camera change: the same held inputs drive the car.
      if (edges[8] && !pressed(4) && !pressed(5) && !typing) cycleDrivingCamera();
      if (typing) {
        release();
        if ((performanceOverlayHasFocus() || recorderText) && edges[1])
          minimizePerformanceOverlay();
        return;
      }
      if (edges[9]) {
        release();
        if (useTextKeyboardStore.getState().session) {
          useTextKeyboardStore.getState().close();
          return;
        }
        useUIStore.getState().togglePauseMenu();
        return;
      }
      if (canControlRecoveryCamera()) {
        release(true);
        const session = useRecoveryCameraStore.getState().session;
        if (session !== recoverySession) { recoverySession = session; recoveryArmed = false; }
        else if (edges[0]) activateWaterReturn();
        const preferences = usePreferencesStore.getState();
        const yaw = axis(pad.axes[2], preferences.controllerDeadzone);
        const pitch = axis(pad.axes[3], preferences.controllerDeadzone);
        const zoom = Number(pressed(5)) - Number(pressed(4));
        if (!recoveryArmed) {
          recoveryArmed = !yaw && !pitch && !pressed(4) && !pressed(5);
          return;
        }
        setRecoveryOrbitInput(yaw, pitch, zoom);
        if (yaw || pitch || zoom || edges.some(Boolean)) reportMenuDevice("controller");
        return;
      }
      releaseRecoveryOrbitInput(); recoverySession = null; recoveryArmed = false;
      if (canDrive()) {
        const riding = passengerBus(useNetworkStore.getState());
        const acted = edges[0] && activateBusAction("pose");
        if (riding || acted) {
          if (riding && !acted && edges[1]) activateBusAction("leave");
          release();
          return;
        }
      }
      if (!canDrive()) {
        release();
        if (!canNavigateMenu()) {
          releasePanelPress();
          return;
        }
        // A held steering/look stick or the button that opened this panel must
        // return to neutral before it can navigate or alter the new panel.
        if (!menuArmed) {
          if (menuNeutral(pad)) menuArmed = true;
          return;
        }
        if (panelPressHeld) {
          if (edges[1]) {
            releasePanelPress();
            routeMenuAction("back");
          }
          return;
        }
        const now = performance.now();
        let navigationSticks: boolean | "left" | "stations" = true;
        if (ui.screen === "heroes" && !ui.overlay && !keyboardOpen && !performanceOverlayHasFocus()) {
          // The D-pad owns menu movement. Reserve the sticks even while the
          // vehicle is loading or the preview is in a fixed cockpit shot.
          const deadzone = usePreferencesStore.getState().controllerDeadzone;
          const vehicle = readRosterSticks(axis(pad.axes[2], deadzone), axis(pad.axes[3], deadzone),
            axis(pad.axes[0], deadzone), now, "vehicle");
          navigationSticks = !vehicle && ui.workshopEntry !== "vehicle";
        } else if ((ui.screen === "welcome" || ui.screen === "main") && !ui.overlay && !keyboardOpen && !performanceOverlayHasFocus()) {
          const deadzone = usePreferencesStore.getState().controllerDeadzone;
          const turn = axis(pad.axes[2], deadzone);
          if (ui.screen === "welcome" && welcomeUsesMenuStick()) {
            readRosterSticks(0, 0, turn, now);
            navigationSticks = "left";
          } else if (ui.screen === "welcome")
            navigationSticks = !readRosterSticks(axis(pad.axes[0], deadzone), axis(pad.axes[1], deadzone), turn, now);
          else {
            const walking = !textOwnsPreview && !ui.mainWorldJoining && !ui.isModeLoading &&
              setWalkInput("stick", axis(pad.axes[0], deadzone), axis(pad.axes[1], deadzone), pressed(10));
            // The walking character owns the left stick. Look with the right
            // stick in both axes, while D-pad stations remain independent.
            if (walking) readRosterSticks(-turn, axis(pad.axes[3], deadzone), 0, now);
            else readRosterSticks(0, 0, turn, now);
            if (!walking) setWalkInput("stick", 0, 0);
            navigationSticks = walking ? false : "stations";
          }
        } else releaseRosterSticks();
        // The current wheel owns directional aiming; Actions and Map keep the
        // ordinary menu controls. Publish neutral too so a new wheel page can
        // require a fresh tilt without polling the controller a second time.
        let radialTilted = false;
        if (ui.overlay === "tactical" && !keyboardOpen && !performanceOverlayHasFocus()) {
          const left = { x: axis(pad.axes[0], 0), y: axis(pad.axes[1], 0) };
          const right = { x: axis(pad.axes[2], 0), y: axis(pad.axes[3], 0) };
          const aim = Math.hypot(left.x, left.y) >= Math.hypot(right.x, right.y) ? left : right;
          const deadzone = Math.max(.28, usePreferencesStore.getState().controllerDeadzone);
          const tilted = Math.hypot(aim.x, aim.y) >= deadzone;
          const consumed = !window.dispatchEvent(new CustomEvent("avensky:tactical-aim", {
            detail: tilted ? aim : { x: 0, y: 0 }, cancelable: true,
          }));
          if (consumed) {
            navigationSticks = false;
            radialTilted = tilted;
          }
        }
        // A fresh press or deliberate stick tilt changes automatic hints. A held or
        // drifting stick must not immediately steal them back from touch or typing.
        const tilted = radialTilted || pad.axes.some(value => Math.abs(value) >= (stickActive ? .25 : .5));
        if ((tilted && !stickActive) || edges.some(Boolean)) reportMenuDevice("controller");
        stickActive = tilted;
        const direction = menuDirections.read(pad, edges, now, navigationSticks);
        if (direction) {
          routeMenuAction(direction);
          return;
        }
        if (edges[4] || edges[5]) {
          routeMenuAction(edges[4] ? "previous_tab" : "next_tab");
          return;
        }
        if ((edges[6] || edges[7]) && hasSecondaryMenuControls(ui)) {
          routeMenuAction(edges[6] ? "previous_option" : "next_option");
          return;
        }
        if (edges[0]) {
          const workshopOpen = ui.screen === "heroes" && !ui.overlay && !keyboardOpen && !performanceOverlayHasFocus();
          if ((ui.overlay === "cockpit" || workshopOpen) && routePhysicalMenuPress(true))
            panelPressHeld = true;
          else routeMenuAction("activate");
        } else if (edges[1]) routeMenuAction("back");
        return;
      }
      const preferences = usePreferencesStore.getState();
      const mode = hubMode();
      const moved = Math.hypot(axis(pad.axes[0], preferences.controllerDeadzone), axis(pad.axes[1], preferences.controllerDeadzone)) > .35;
      const beganMoving = moved && !movingStick;
      movingStick = moved;
      if (hubTransitionLocked()) {
        if (edges[1] || edges[3] || beganMoving) cancelBoarding();
        release(); return;
      }
      if (mode === "foot" && edges[1] && cancelHubConversation()) return;
      if (mode && edges[3]) {
        interactInHub();
        return;
      }
      if (mode === "foot") {
        if (!onFoot) release();
        onFoot = true;
        const turn = axis(pad.axes[0], preferences.controllerDeadzone);
        const advance = -axis(pad.axes[1], preferences.controllerDeadzone);
        const look = axis(pad.axes[2], preferences.controllerDeadzone);
        if (!footArmed) {
          footArmed = !turn && !advance && !look && ![0, 3, 10, 12].some(pressed);
          releaseHubMove("gamepad");
          return;
        }
        if (edges[12]) {
          releaseHubMove("gamepad");
          ui.setOverlay("phone");
          return;
        }
        if (edges[10]) toggleHubRun();
        setHubMove("gamepad", turn, advance);
        setHubClimb("gamepad",pressed(0));
        const now = performance.now(), dt = footLookAt ? Math.min(.1, Math.max(0, (now - footLookAt) / 1000)) : 1 / 60;
        footLookAt = now;
        turnHubCamera(-look * 2.7 * dt * preferences.cameraSensitivity);
        if (edges[0]) jumpInHub();
        return;
      }
      onFoot = false;
      const steer = calibratedSteering(pad.axes[0], preferences);
      const tank=useNetworkStore.getState().getMe()?.vehicle_id==='tank';
      const mechanic=isMechanicPlayer();
      const secondary=useCombatStore.getState().secondaryWeapon;
      if(lastSecondary!==secondary){secondaryFireArmed=false;lastSecondary=secondary;}
      if(!pressed(15))secondaryFireArmed=true;
      if (combatIntent.enabled||mechanic) {
        if(tank){
          setWeaponHeld('gamepad','primary',armed&&pressed(5));
          setWeaponHeld('gamepad','secondary',armed&&secondaryFireArmed&&pressed(15));
          combatIntent.gamepadFire=false;
        }else combatIntent.gamepadFire=armed&&pressed(5);
      }else combatIntent.gamepadFire=false;
      if (combatIntent.enabled && armed) aimCombat(axis(pad.axes[2], preferences.controllerDeadzone)*0.035, axis(pad.axes[3], preferences.controllerDeadzone)*0.035);
      const motion = useNetworkStore.getState();
      const me = motion.getMe();
      const transmission=unpackCockpit(me?.cockpit_mask);
      const {throttle,brake}=controllerDrive(
        trigger(pad.buttons[7]?.value),trigger(pad.buttons[6]?.value),
        combatIntent.enabled ? 0 : -axis(pad.axes[3],preferences.controllerDeadzone),
        transmission.automatic&&transmission.gear>=1&&transmission.gear<=6,
        Boolean(activeBoatPropulsion(motion)),
      );
      const handbrake = Number(pressed(1));
      // After menu/focus/device changes, release and re-engage drive controls.
      // B used to leave a menu must not immediately become a held handbrake.
      if (!armed) {
        if (
          steer !== 0 ||
          throttle !== 0 ||
          brake !== 0 ||
          handbrake !== 0 ||
          pressed(4) ||
          pressed(5) ||
          pressed(10) ||
          (tank&&(pressed(14)||pressed(15)))
        )
          return;
        armed = true;
      }
      const store = useInputStore.getState();
      // Visible recording keeps priority over manual upshift on A/Cross.
      if (
        edges[0] &&
        useUIStore.getState().screen === "sandbox" &&
        useRenderSettingsStore.getState().overlay
      )
        togglePerformanceCapture();
      else if (edges[0]) stepManualGear(1);
      store.setAnalogFromSource("gamepad", {
        throttle,
        steer,
        brake,
        handbrake,
      });
      if(mechanic&&edges[4])void requestNearestRevive();
      const guardDps=isGuardDpsPlayer();
      if(guardDps&&edges[4])void requestGuardBoost();
      combatIntent.gamepadRam=tank&&combatIntent.enabled&&armed&&pressed(4);
      store.setHeldVehicleFlag("gamepad", VehicleFlags.BOOST, !tank&&!mechanic&&!guardDps&&pressed(4));
      store.setHeldPlayerFlag("gamepad", PlayerFlags.HONK, !combatIntent.enabled&&!mechanic && pressed(5));
      if (edges[2]) store.toggleVehicleFlag(VehicleFlags.ENGINE_ON);
      if (edges[3]) {if(cycleTankWeapon())secondaryFireArmed=false;else store.toggleVehicleFlag(VehicleFlags.HEADLIGHTS);}
      if (edges[12]) {
        if (combatIntent.enabled && barrageReady(useNetworkStore.getState())) barragePressStarted = performance.now();
        else if(tank) resetTurretOrientation();
        else store.toggleVehicleFlag(VehicleFlags.HAZARDS);
      }
      if (barragePressStarted !== null) {
        if (!combatIntent.enabled) barragePressStarted = null;
        else if (!pressed(12)) {
          barragePressStarted = null;
          if(tank) resetTurretOrientation();
          else store.toggleVehicleFlag(VehicleFlags.HAZARDS);
        } else if (performance.now() - barragePressStarted >= 600) {
          barragePressStarted = null;
          void requestTankBarrage();
        }
      }
      if (edges[14]) {if(tank)void requestTankBarrier();else if(isDiveShieldPlayer()&&combatIntent.enabled)void requestDiveShield();else store.toggleVehicleFlag(VehicleFlags.BLINKER_LEFT);}
      if (edges[15]&&!(tank&&combatIntent.enabled)) store.toggleVehicleFlag(VehicleFlags.BLINKER_RIGHT);
      if (edges[11]) {
        if(combatIntent.enabled)toggleTurretOrientationLock();
        else if(!stepManualGear(-1))store.togglePlayerFlag(PlayerFlags.DYNO);
      }
      if (edges[13]) {if(!toggleTankScope())store.togglePlayerFlag(PlayerFlags.RADIO);}
      if (edges[10]) {
        if (resetTimer !== null) window.clearTimeout(resetTimer);
        store.setHeldPlayerFlag("gamepad", PlayerFlags.RESET, true);
        resetTimer = window.setTimeout(() => {
          resetTimer = null;
          useInputStore
            .getState()
            .setHeldPlayerFlag("gamepad", PlayerFlags.RESET, false);
        }, 100);
      }
    }
    window.addEventListener("gamepadconnected", startPolling);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("focusin", onFocusIn);
    startPolling();
    return () => {
      cancelAnimationFrame(frameId);
      stopTrackingMenuInput();
      window.removeEventListener("gamepadconnected", startPolling);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("focusin", onFocusIn);
      unsubscribeGame();
      unsubscribeSelection();
      unsubscribeUI();
      unsubscribeHubTransition();
      unsubscribePerformance();
      releasePanelPress();
      release();
    };
  }, []);
  return null;
}
