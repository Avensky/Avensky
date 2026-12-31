import {FlightPracticeReadout} from "../vehicles/FlightPracticeReadout";
import {DrivingIgnition} from './Cockpit/DrivingIgnition';
import {useCombatStore} from '../combat/combatStore';
import {useCombatAllowed} from '../combat/combatCapability';
import {VehicleAbilityActions} from '../combat/VehicleAbilityActions';
import {VehicleAimControls} from '../combat/TurretJoystick';
/** Driving console composition. Each group has its own persisted visibility;
 * the two physical levers are peers and the assist bank sits beside the pedals.
 * Components own requests, preferences own layout, Rust owns actual vehicle state. */
import "./Cockpit/driverConsole.css";
import "./Cockpit/cockpit.css";
import { usePreferencesStore } from "../store/preferences/index";
import { UtilityDock } from "./hud/UtilityDock";
import { DriveGearControl, ParkingBrakeControl } from "./Cockpit/DriveControls";
import { DriveAssists } from "./Cockpit/DriveAssists";
import { HudGroup } from "./HudGroup";
import Pedals from "./Pedals";
import { SmallBoatControls } from "./SmallBoatControls";
import { activeBoatPropulsion } from "../vehicles/activeBoatPropulsion";
import { TouchStick } from "../controls/TouchControls";
import { CommsLauncher } from "./Tactical/TacticalWheel";
import { DrivingExitControl } from "./DrivingExitControl";
import { useLayoutEffect, useRef } from "react";
import { bindCockpitBlocker, useDriverCockpit } from "../vehicles/cockpit/cockpitProjection";
import { useMotionView } from "../store/session/networkViews";
import { isTestAircraft, stagingTestVehicle } from "../vehicles/stagingTestVehicles";

export default function ControlsPanel({ controlsOnly = false, cockpitInstruments = false, cockpitPresentation }: {
  controlsOnly?: boolean; cockpitInstruments?: boolean; cockpitPresentation?: { active: boolean; console: boolean };
}) {
  const armed=useCombatStore(s=>s.enabled);
  const allowed=useCombatAllowed();
  const groups = usePreferencesStore(s=>s.hudGroups);
  const flight = useMotionView(s => isTestAircraft(stagingTestVehicle(s.getMe()?.vehicle_id)));
  const propulsion = useMotionView(activeBoatPropulsion);
  const roadControls = !flight && !propulsion;
  const layout = usePreferencesStore((s) => s.touchLayout);
  const liveIntegrated = useDriverCockpit(s => s.active);
  const liveConsole = useDriverCockpit(s => s.console);
  const integrated = cockpitPresentation?.active ?? liveIntegrated;
  const fitted = roadControls && integrated && (cockpitPresentation?.console ?? liveConsole);
  const physicalControls = useRef<HTMLElement>(null);
  const aimControls=!propulsion&&!controlsOnly&&allowed&&armed&&groups.turret;
  const expanded=roadControls&&(groups.parking||groups.shifter||(!fitted&&(groups.ignition||(!controlsOnly&&groups.assists))));
  useLayoutEffect(() => physicalControls.current ? bindCockpitBlocker("drive-dock", physicalControls.current,
    // The landscape equipment wrapper uses display: contents and has no box.
    ".console-foot-controls > *, .drive-comms-slot > *, .dock-equipment, .hud-parking, .hud-shifter, .turret-aim-module") : undefined,
    [groups, layout, integrated, fitted, aimControls, expanded, flight, propulsion]);
  return (
    <>
      {flight && <FlightPracticeReadout/>}
      {!controlsOnly && <UtilityDock cockpitPresentation={cockpitPresentation} />}
      <aside
        ref={physicalControls}
        className="drive-dock"
        data-futuristic={groups.futuristic}
        data-native-dash={integrated && roadControls && !aimControls}
        data-expanded={expanded}
        data-aim-controls={aimControls}
        aria-label={propulsion ? "Boat controls" : flight ? "Aircraft controls" : "Drive controls"}
      >
        {/* The fitted dashboard owns these actions. Other layouts reserve a
            separate row clear of the transparent handbrake press target. */}
        {!fitted && <div className="drive-comms-slot"><DrivingExitControl /><CommsLauncher /></div>}
        {(expanded||aimControls) && (
          <div className="dock-equipment">
            <div
              className={`transmission-console hud-transmission${aimControls?" ability-control-deck":""}`}
              data-compact="true"
            >
              {<HudGroup
                id="parking"
                title="PARKING BRAKE"
                className="hud-parking"
              >
                <ParkingBrakeControl drift />
              </HudGroup>}
              <div className="hud-drive-turret-stack">
                {<HudGroup id="shifter" title="SHIFTER" className="hud-shifter"><DriveGearControl dock /></HudGroup>}
                {aimControls&&<HudGroup id="turret" title="TURRET" className="hud-turret"><VehicleAimControls showActions={!groups.futuristic}/></HudGroup>}
              </div>
            </div>
          </div>
        )}
        {groups.futuristic && aimControls && <VehicleAbilityActions/>}
        {/* This row defines the shared radio/HVAC width in styles/layout.css. */}
        <div className="console-foot-controls">
          {roadControls && !fitted && (!groups.futuristic || integrated) && <DrivingIgnition/>}
          {(roadControls && !fitted && !controlsOnly && (!groups.futuristic || cockpitInstruments) &&
            <HudGroup
              id="assists"
              title="DRIVING ASSISTS"
              className="hud-assists"
            >
              <DriveAssists compact />
            </HudGroup>
          )}
          {(
            <HudGroup id="pedals" title={propulsion === "sail" ? "SAIL TRIM" : propulsion === "paddle" ? "PADDLE" : flight ? "FLIGHT CONTROLS" : "PEDALS"} className="pedal-hud">
              {propulsion ? <SmallBoatControls key={propulsion} propulsion={propulsion}/> : flight ? <Pedals key="flight" flight/> : layout === "pedals" ? (
                <Pedals />
              ) : (
                <>
                  <TouchStick axis="throttle" />
                  <Pedals brakeOnly />
                </>
              )}
            </HudGroup>
          )}
        </div>
      </aside>
    </>
  );
}
