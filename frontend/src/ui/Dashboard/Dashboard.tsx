import { useMotionView } from "../../store/session/networkViews";
import { memo, useEffect, useLayoutEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  startVehicleTelemetry,
  useVehicleTelemetryStore,
} from "../../store/telemetry/vehicleTelemetryStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import Speedometer from "./Speedometer";
import Revolutions from "./Revolutions";
import FuelTemp from "./FuelTemp";
import { MPH_TO_KPH } from "./gaugeGeometry";
import { displayPower, instrumentBrightness } from "./dashboardModel";
import { ResourceRing } from "./ResourceRings";
import { syncStarterPulse } from "../engineDisplayState";
import "./dashboard.css";

// Position/yaw and unrelated controls must not redraw all three instrument faces.
const SpeedInstrument = memo(function SpeedInstrument() {
  const tank=useMotionView(s=>s.getMe()?.vehicle_id==='tank');
  const ram=useMotionView(s=>(s.getMe()?.combat?.ram_remaining??0)>0);
  const d = useVehicleTelemetryStore(
      useShallow((s) => ({
        speed: s.data.speedKph,
        cluster: s.data.clusterMask,
        fields: s.data.config.clusterFields,
        maxSpeed:s.data.config.speedMaxKph,
        condition: s.data.conditionFraction,
      })),
    ),
    units = usePreferencesStore((s) => s.speedUnit);
  return (
    <div className="dashboard-speed">
      <Speedometer
        speedKph={d.speed}
        maxKph={tank&&(ram||(d.speed??0)>d.maxSpeed)?d.maxSpeed*2.5:d.maxSpeed}
        unit={units === "mph" ? "MPH" : "KM/H"}
        clusterMask={d.cluster}
        clusterFields={d.fields}
      />
      <ResourceRing kind="speed" fraction={d.condition} />
    </div>
  );
});
const RpmInstrument = memo(function RpmInstrument() {
  const units = usePreferencesStore((s) => s.speedUnit);
  const d = useVehicleTelemetryStore(
    useShallow((s) => ({
      rpm: s.data.rpm,
      gear: s.data.gear,
      // The speed needle reads full precision in SpeedInstrument. This LCD
      // only changes when the displayed integer or selected unit changes.
      speed: s.data.speedKph === null ? null : Math.round(
        units === "mph" ? s.data.speedKph / MPH_TO_KPH : s.data.speedKph,
      ),
      engineOn: s.data.engineOn,
      signal: s.data.signal,
      instrumentPower: s.data.instrumentPower,
      resourceMask: s.data.resourceMask,
      cabinMask: s.data.cabinMask,
      cockpitMask: s.data.cockpitMask,
      vehicleMask: s.data.vehicleMask,
      clusterMask: s.data.clusterMask,
      config: s.data.config,
      boost: s.data.boostFraction,
      boostActive: s.data.boostActive,
    })),
  );
  const unit = units === "mph" ? "MPH" : "KM/H";
  const park =
    d.cockpitMask !== null &&
    Boolean(d.cockpitMask & 64) &&
    ((d.cockpitMask >>> 7) & 15) === 8;
  return (
    <div className="dashboard-rpm">
      <Revolutions
        rpm={d.rpm}
        gear={d.gear}
        maxRpm={d.config.maxRpm}
        redlineRpm={d.config.redlineRpm}
        speed={d.speed}
        unit={unit}
        power={displayPower(d)}
        vehicleMask={d.vehicleMask}
        clusterMask={d.clusterMask}
        park={park}
      />
      <ResourceRing kind="rpm" fraction={d.boost} active={d.boostActive} />
    </div>
  );
});
const FuelInstrument = memo(function FuelInstrument() {
  const ultimateActive=useMotionView(s=>(s.getMe()?.barrage?.ticks_left??0)>0);
  const d = useVehicleTelemetryStore(
    useShallow((s) => ({
      fuel: s.data.fuelLiters,
      temp: s.data.tempC,
      config: s.data.config,
      cluster: s.data.clusterMask,
      resourceMask: s.data.resourceMask,
      engineOn: s.data.engineOn,
      signal: s.data.signal,
      instrumentPower: s.data.instrumentPower,
      cabinMask: s.data.cabinMask,
      abs: s.data.absEnabled,
      tcs: s.data.tcsEnabled,
      cockpit: s.data.cockpitMask,
      ultimate: s.data.ultimateFraction,
    })),
  );
  return (
    <FuelTemp
      fuel={d.fuel}
      temp={d.temp}
      config={d.config}
      clusterMask={d.cluster}
      resourceMask={d.resourceMask}
      power={displayPower(d)}
      absEnabled={d.abs}
      tcsEnabled={d.tcs}
      live={d.signal === "live"}
      cockpitMask={d.cockpit}
      ultimateActive={ultimateActive}
      ultimate={d.ultimate}
    />
  );
});
export default function Dashboard() {
  const { signal, engineOn, power, held } = useVehicleTelemetryStore(
    useShallow((s) => ({
      signal: s.data.signal,
      engineOn: s.data.engineOn,
      power: displayPower(s.data),
      held: s.data.signal === 'stale' && s.data.instrumentPower !== undefined,
    })),
  );
  const root = useRef<HTMLElement>(null);
  const level = usePreferencesStore((s) => s.dashboardBrightness);
  const highContrast = usePreferencesStore((s) => s.highContrast);
  const brightness = instrumentBrightness(
    level,
    power === "running" || power === "cranking" || power === "on",
    highContrast,
  );
  useLayoutEffect(() => {
    syncStarterPulse(root.current);
  }, [power]);
  useEffect(startVehicleTelemetry, []);
  return (
    <section
      ref={root}
      className="driving-dashboard"
      data-signal={signal}
      data-engine-on={engineOn}
      data-power={power}
      data-power-held={held}
      aria-description={held ? 'Signal delayed. Readings are unavailable; illumination retains the last confirmed power temporarily.' : undefined}
      aria-label="Vehicle instruments"
    >
      <div
        className="dashboard-cluster"
        style={{
          filter: brightness === 1 ? "none" : `brightness(${brightness})`,
        }}
      >
        <SpeedInstrument />
        <RpmInstrument />
        <FuelInstrument />
      </div>
    </section>
  );
}
