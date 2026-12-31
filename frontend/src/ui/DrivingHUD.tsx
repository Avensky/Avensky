import { BusBoarding } from "../game/social/BusBoarding";
import { passengerBus } from "../game/social/busSeat";
import { crewedKayak } from "../game/social/kayakSeat";
import { KayakBoarding } from "../game/social/KayakBoarding";
import { SailInstruments } from "../vehicles/SailInstruments";
import { activeBoatPropulsion } from "../vehicles/activeBoatPropulsion";
import {BridgeControls} from '../world/props/BridgeLever';
import { useMotionView } from "../store/session/networkViews";
import { DrivingIgnition } from './Cockpit/DrivingIgnition';
import { FuturisticHUD } from "./FuturisticHUD/FuturisticHUD";
import { TeammateHUD } from "./FuturisticHUD/TeammateHUD";
import { CenterCombatDock } from "./FuturisticHUD/CenterCombatDock";
import {CombatNotices} from "../combat/CombatNotices";
import {VehicleHealthHUD} from '../combat/VehicleHealthHUD';
import {ActiveEffectsBar} from '../combat/ActiveEffectsBar';
import {useCombatStore} from '../combat/combatStore';
import {useCombatAllowed} from '../combat/combatCapability';
import {EditorDriveBar} from '../worldBuilder/vehicleEditor/EditorDriveBar';
import { WeaponSelector } from '../combat/WeaponSelector';
import { ChatDock } from "./ChatDock";
import { useEffect, useState, type CSSProperties } from "react";
import { useShallow } from "zustand/react/shallow";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { InspectionPanel } from "./InspectionPanel";
import ControlsPanel from "./ControlsPanel";
import Steering from "./Steering";
import Dashboard from "./Dashboard/Dashboard";
import { usePerformanceOverlayStore } from "../performance/performanceOverlayStore";
import { startVehicleTelemetry } from "../store/telemetry/vehicleTelemetryStore";
import { HudGroup } from "./HudGroup";

import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import { useMenuInputDevice } from "../components/controller/useMenuInputDevice";
import { HubHud } from "../game/hub/HubHud";
import { useHubStore } from "../game/hub/hubStore";
import { useNetworkStore } from "../store/session/networkStore";
import { CommsLauncher } from "./Tactical/TacticalWheel";
import { DraftingHUD } from "./DraftingHUD";
import { TornadoNotice } from "./TornadoNotice";
import { GameplayHeader } from "./GameplayHeader";
import { DrivingExitControl } from "./DrivingExitControl";
import { useDriverCockpit } from "../vehicles/cockpit/cockpitProjection";
import { WorldCockpitControls } from "./Cockpit/WorldCockpitControls";
import { useCockpitView } from "./Cockpit/cockpitView";
import { useGameStore } from "../store/presentation/gameStore";
import { hasRecoveryCamera, useRecoveryCameraStore } from "../components/camera/recoveryCamera";

const boatHud = { instruments: false, wheel: false, stalks: false, active: false, console: false };
function useVehicleRecovery() {
  const session = useRecoveryCameraStore(s => s.session);
  return useMotionView(useShallow(state => {
    const me = state.getMe();
    // A partial same-session snapshot is not an alive packet. Keep the HUD in
    // the camera owner's temporary state until confirmed recovery or invalidation.
    const retained = session && hasRecoveryCamera() ? session : null;
    const defeated = state.connected && me?.id === state.playerId && me.health?.defeated === true &&
      (state.room_id === null || me.room_id === state.room_id);
    return { recovering: Boolean(retained || defeated),
      scope: `${state.playerId}/${state.room_id}/${me?.vehicle_id ?? retained?.vehicleId ?? ""}` };
  }));
}

export function DrivingOverlay({ hud }: { hud: boolean }) {
  const device = useMenuInputDevice();
  const touch = device === "touch";
  const player = useNetworkStore(s => s.playerId);
  const room = useNetworkStore(s => s.room_id);
  const vehicle = useNetworkStore(s => s.getMe()?.vehicle_id);
  const inspector = usePerformanceOverlayStore(s => s.focused);
  const { recovering } = useVehicleRecovery();
  const inBow = useMotionView(s => Boolean(crewedKayak(s.snapshot?.entities ?? [], s.playerId)));
  const inBus = useMotionView(s => !!passengerBus(s));
  const nativeConsole = useDriverCockpit(s => s.active && s.console);
  const walking = useHubStore(s => !inBow && s.world === room && Boolean(s.actors[player]));
  const drivingVehicle = useHubStore(s => !inBow && s.world !== null && s.world === room && Boolean(vehicle && s.walkingVehicles.includes(vehicle)) && !s.actors[player]);
  return (
    <>
      <BusBoarding />
      {!inBus && !walking && (hud || touch) && <DrivingHUD controlsOnly={!hud} />}
      {!inBus && !walking && !hud && !touch && <VehicleHealthHUD />}
      {!inBus && !walking && !hud && !touch && <div className={nativeConsole && !inBow ? "driving-hud" : "drive-comms-fallback"}
        data-driving-controls inert={inspector || recovering}
        style={{ display: recovering ? "none" : undefined }}
        onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
        {nativeConsole && !inBow ? <WorldCockpitControls /> : <><DrivingExitControl /><CommsLauncher /></>}
      </div>}
      <HubHud drivingVehicle={!inBus && drivingVehicle} walking={walking} showMissions={hud} />
      <KayakBoarding />
      <GameplayHeader walking={walking} />
    </>
  );
}

export function DrivingHUD({ controlsOnly = false }: { controlsOnly?: boolean }) {
  const { recovering, scope } = useVehicleRecovery();
  const camera = useGameStore(s => s.camera);
  const nativeEnabled = useCockpitView(s => s.integrated);
  const gaugeDisplay = useCockpitView(s => s.gaugeDisplay);
  const ctf = useMotionView((s) => Boolean(s.snapshot?.match_state));
  const battle = useCombatAllowed();
  const scoped=useCombatStore(s=>s.scope&&s.enabled);
  const drivingLayout = usePreferencesStore((s) => s.drivingLayout);
  const touch = usePreferencesStore((s) => s.showTouchControls),
    dock = usePreferencesStore((s) => s.showDriveControls),
    drop = usePreferencesStore((s) => s.wheelDrop);
  const groups = usePreferencesStore((s) => s.hudGroups);
  const lowDetail = useRenderSettingsStore(s => s.lowDetail);
  const propulsion = useMotionView(activeBoatPropulsion);
  const unpowered = propulsion === "paddle" || propulsion === "sail";
  const liveCockpit = useDriverCockpit(useShallow(s => ({
    player: s.player, instruments: s.instruments, wheel: s.wheel, stalks: s.stalks, active: s.active, console: s.console,
  })));
  // Recovery changes the camera, not the player's saved dashboard. Retain the
  // mounted control family so the exterior view cannot load a legacy wheel or
  // cluster at impact. The actual projected targets still follow their owner.
  const [prior, setPrior] = useState({ scope, recovering: false, awaitingNative: false,
    presentation: null as typeof liveCockpit | null });
  const previous = prior.scope === scope ? prior : null;
  // The alive packet restores the camera before its next rendered projection.
  // Keep the native family even if a packet gap briefly detached its model.
  const awaitingNative = Boolean(!recovering &&
    (previous?.awaitingNative || (previous?.recovering && previous.presentation?.active)) &&
    camera === "FIRST_PERSON" && nativeEnabled &&
    (!liveCockpit.player || liveCockpit.player === previous?.presentation?.player) && !liveCockpit.active);
  const remembered = recovering || awaitingNative ? previous?.presentation ?? null : liveCockpit;
  // Adjust remembered presentation before React commits children. Waiting for an
  // effect would mount the fallback widgets for one frame at either handoff.
  if (prior.scope !== scope || prior.recovering !== recovering ||
      prior.awaitingNative !== awaitingNative || prior.presentation !== remembered) {
    setPrior({ scope, recovering, awaitingNative, presentation: remembered });
  }
  // The guest's parked road car may still own its native cockpit while the
  // camera follows the bow. Keep touch steering, instruments and nav on the boat.
  const presentation = unpowered ? boatHud : recovering || awaitingNative ? remembered ?? {
    instruments: true, wheel: true, stalks: true, active: true, console: true,
  } : liveCockpit;
  const { instruments: integratedInstruments, wheel: integratedWheel,
    stalks: integratedStalks, active: integrated } = presentation;
  // Retain the chosen HUD through recovery. A player joining a wreck for the
  // first time can defer the hidden instruments until the live drive resumes.
  const showGaugeHud = !integratedInstruments ||
    (gaugeDisplay === "on-screen" && (!recovering || remembered !== null));
  const needsTelemetry =
    groups.ignition || groups.shifter || groups.parking ||
    (!controlsOnly && (groups.wheel || groups.stalks || groups.display ||
      groups.missions || groups.climate || groups.assists));
  useEffect(
    () => (needsTelemetry ? startVehicleTelemetry() : undefined),
    [needsTelemetry],
  );
  const inspector = usePerformanceOverlayStore((s) => s.focused);
  return (
    <div
      className="driving-hud"
      style={{"--wheel-drop":drop} as CSSProperties}
      data-scoped={scoped}
      data-recovering={recovering}
      data-driving-layout={drivingLayout}
      data-touch-visible={touch}
      data-drive-controls={dock}
      data-ctf-match={ctf}
      data-futuristic={groups.futuristic}
      data-low-detail={lowDetail}
      inert={inspector}
      onPointerDownCapture={(event) => {
        if (
          (event.target as Element).closest('button,[role="slider"]:not(input)')
        ) {
          event.preventDefault();
          const focused = document.activeElement;
          if (
            focused instanceof HTMLElement &&
            event.currentTarget.contains(focused)
          )
            focused.blur();
        }
      }}
      onMouseDownCapture={(event) => {
        if (
          (event.target as Element).closest('button,[role="slider"]:not(input)')
        )
          event.preventDefault();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onPointerCancel={(event) => event.stopPropagation()}
      onKeyUp={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === " " || event.key === "Enter") event.stopPropagation();
      }}
      onClick={(event) => event.stopPropagation()}
    >
      {!controlsOnly && (
        <div className="hud-top-left">
          {showGaugeHud && propulsion !== "paddle" && <HudGroup id="gauges" title="INSTRUMENTS" className="instrument-hud">
            {propulsion === "sail" ? <SailInstruments /> : <Dashboard />}
          </HudGroup>}
          {battle && groups.teammates && <TeammateHUD />}
        </div>
      )}
      {((groups.wheel && !integratedWheel) || (groups.stalks && !integratedStalks)) && (
        <section className="hud-group wheel-hud" data-hud-group={groups.wheel ? "wheel" : "stalks"} aria-label={groups.wheel ? "STEERING group" : "WHEEL LEVERS group"}>
          <div
            className="wheel-stage"
            style={{ "--wheel-drop": drop } as CSSProperties}
          >
            <Steering showStalks={!integratedStalks} showWheel={!integratedWheel} />
          </div>
        </section>
      )}
      {integrated && <WorldCockpitControls />}

      {!unpowered && groups.futuristic && groups.ignition && !integrated && <div className="wheel-ignition-station"><DrivingIgnition/></div>}
      {!controlsOnly && (
        <>
          <TornadoNotice />
          {groups.assists && !recovering && !inspector && !scoped && <DraftingHUD />}
          <EditorDriveBar />
          {(battle || (!unpowered && groups.futuristic && !integratedInstruments)) && <CenterCombatDock>
            {battle && <ActiveEffectsBar />}
            {battle && <WeaponSelector />}
            {!unpowered && groups.futuristic && <FuturisticHUD cockpit={integratedInstruments} />}
          </CenterCombatDock>}
          <BridgeControls />
          <CombatNotices />
          <InspectionPanel />
          {groups.chat && <ChatDock />}
        </>
      )}
      <VehicleHealthHUD />
      <ControlsPanel controlsOnly={controlsOnly} cockpitInstruments={integratedInstruments} cockpitPresentation={presentation} />
    </div>
  );
}
