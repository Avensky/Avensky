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
import { TouchStick } from "../controls/TouchControls";
import { CommsLauncher } from "./Tactical/TacticalWheel";
import { DrivingEssentials } from "./DrivingEssentials";

export default function ControlsPanel({ controlsOnly = false }: { controlsOnly?: boolean }) {
  const armed=useCombatStore(s=>s.enabled);
  const allowed=useCombatAllowed();
  const groups = usePreferencesStore(s=>s.hudGroups);
  const layout = usePreferencesStore((s) => s.touchLayout);
  const aimControls=!controlsOnly&&allowed&&armed&&groups.turret;
  const expanded=groups.parking||groups.shifter||groups.ignition||(!controlsOnly&&groups.assists);
  return (
    <>
      {!controlsOnly && <UtilityDock />}
      <aside
        className="drive-dock"
        data-futuristic={groups.futuristic}
        data-expanded={expanded}
        data-aim-controls={aimControls}
        aria-label="Drive controls"
      >
        {/* The transparent handbrake area is also a press target. Give Actions and Comms
            their own row; bottom anchoring keeps every physical control put. */}
        <div className="drive-actions-slot"><DrivingEssentials>
          <div className="drive-comms-slot"><CommsLauncher /></div>
        </DrivingEssentials></div>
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
                {<HudGroup id="shifter" title="SHIFTER" className="hud-shifter"><DriveGearControl /></HudGroup>}
                {aimControls&&<HudGroup id="turret" title="TURRET" className="hud-turret"><VehicleAimControls showActions={!groups.futuristic}/></HudGroup>}
              </div>
            </div>
          </div>
        )}
        {groups.futuristic && aimControls && <VehicleAbilityActions/>}
        {/* This row defines the shared radio/HVAC width in styles/layout.css. */}
        <div className="console-foot-controls">
          {!groups.futuristic && <DrivingIgnition/>}
          {(!controlsOnly && !groups.futuristic &&
            <HudGroup
              id="assists"
              title="DRIVING ASSISTS"
              className="hud-assists"
            >
              <DriveAssists compact />
            </HudGroup>
          )}
          {(
            <HudGroup id="pedals" title="PEDALS" className="pedal-hud">
              {layout === "pedals" ? (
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
