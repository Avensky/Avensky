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
import { useEffect, type CSSProperties } from "react";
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
import { TornadoNotice } from "./TornadoNotice";
import { GameplayHeader } from "./GameplayHeader";
import { DrivingExitControl } from "./DrivingExitControl";
import { useDriverCockpit } from "../vehicles/cockpit/cockpitProjection";
import { WorldCockpitControls } from "./Cockpit/WorldCockpitControls";

export function DrivingOverlay({ hud }: { hud: boolean }) {
  const device = useMenuInputDevice();
  const touch = device === "touch";
  const player = useNetworkStore(s => s.playerId);
  const room = useNetworkStore(s => s.room_id);
  const vehicle = useNetworkStore(s => s.getMe()?.vehicle_id);
  const inspector = usePerformanceOverlayStore(s => s.focused);
  const walking = useHubStore(s => s.world === room && Boolean(s.actors[player]));
  const drivingVehicle = useHubStore(s => s.world !== null && s.world === room && Boolean(vehicle && s.walkingVehicles.includes(vehicle)) && !s.actors[player]);
  return (
    <>
      {!walking && (hud || touch) && <DrivingHUD controlsOnly={!hud} />}
      {!walking && !hud && !touch && <div className="drive-comms-fallback" data-driving-controls inert={inspector}
        onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
        <DrivingExitControl /><CommsLauncher />
      </div>}
      <HubHud drivingVehicle={drivingVehicle} walking={walking} showMissions={hud} />
      <GameplayHeader walking={walking} />
    </>
  );
}

export function DrivingHUD({ controlsOnly = false }: { controlsOnly?: boolean }) {
  const ctf = useMotionView((s) => Boolean(s.snapshot?.match_state));
  const battle = useCombatAllowed();
  const scoped=useCombatStore(s=>s.scope&&s.enabled);
  const drivingLayout = usePreferencesStore((s) => s.drivingLayout);
  const touch = usePreferencesStore((s) => s.showTouchControls),
    dock = usePreferencesStore((s) => s.showDriveControls),
    drop = usePreferencesStore((s) => s.wheelDrop);
  const groups = usePreferencesStore((s) => s.hudGroups);
  const lowDetail = useRenderSettingsStore(s => s.lowDetail);
  const integratedInstruments = useDriverCockpit(s => s.instruments);
  const integratedWheel = useDriverCockpit(s => s.wheel);
  const integratedStalks = useDriverCockpit(s => s.stalks);
  const integrated = useDriverCockpit(s => s.active);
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
          {!integratedInstruments && <HudGroup id="gauges" title="INSTRUMENTS" className="instrument-hud">
            <Dashboard />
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

      {groups.futuristic && groups.ignition && !integrated && <div className="wheel-ignition-station"><DrivingIgnition/></div>}
      {!controlsOnly && (
        <>
          <TornadoNotice />
          <EditorDriveBar />
          {(battle || (groups.futuristic && !integratedInstruments)) && <CenterCombatDock>
            {battle && <ActiveEffectsBar />}
            {battle && <WeaponSelector />}
            {groups.futuristic && <FuturisticHUD cockpit={integratedInstruments} />}
          </CenterCombatDock>}
          <BridgeControls />
          <CombatNotices />
          <VehicleHealthHUD />
          <InspectionPanel />
          {groups.chat && <ChatDock />}
        </>
      )}
      <ControlsPanel controlsOnly={controlsOnly} cockpitInstruments={integratedInstruments} />
    </div>
  );
}
