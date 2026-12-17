import { useMotionView } from "../../store/session/networkViews";
import { memo, useEffect, useLayoutEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  selectDashboardTelemetry,
  type VehicleTelemetry,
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

function useInstrumentReadings<T>(select: (data: VehicleTelemetry) => T) {
  return useVehicleTelemetryStore(useShallow((s) => select(selectDashboardTelemetry(s))));
}

// Position/yaw and unrelated controls must not redraw all three instrument faces.
const SpeedInstrument = memo(function SpeedInstrument() {
  const tank=useMotionView(s=>s.getMe()?.vehicle_id==='tank');
  const ram=useMotionView(s=>(s.getMe()?.combat?.ram_remaining??0)>0);
  const d = useInstrumentReadings((data) => ({
    speed: data.speedKph,
    cluster: data.clusterMask,
    fields: data.config.clusterFields,
    maxSpeed: data.config.speedMaxKph,
    condition: data.conditionFraction,
  }));
  const units = usePreferencesStore((s) => s.speedUnit);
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
  const d = useInstrumentReadings((data) => ({
    rpm: data.rpm,
    gear: data.gear,
    // The speed needle reads full precision in SpeedInstrument. This LCD
    // only changes when the displayed integer or selected unit changes.
    speed: data.speedKph === null ? null : Math.round(
      units === "mph" ? data.speedKph / MPH_TO_KPH : data.speedKph,
    ),
    engineOn: data.engineOn,
    signal: data.signal,
    instrumentPower: data.instrumentPower,
    resourceMask: data.resourceMask,
    cabinMask: data.cabinMask,
    cockpitMask: data.cockpitMask,
    vehicleMask: data.vehicleMask,
    clusterMask: data.clusterMask,
    config: data.config,
    boost: data.boostFraction,
    boostActive: data.boostActive,
  }));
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
  const d = useInstrumentReadings((data) => ({
    fuel: data.fuelLiters,
    temp: data.tempC,
    config: data.config,
    cluster: data.clusterMask,
    resourceMask: data.resourceMask,
    engineOn: data.engineOn,
    signal: data.signal,
    instrumentPower: data.instrumentPower,
    cabinMask: data.cabinMask,
    abs: data.absEnabled,
    tcs: data.tcsEnabled,
    cockpit: data.cockpitMask,
    ultimate: data.ultimateFraction,
  }));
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
  const { signal, engineOn, power, held } = useInstrumentReadings((data) => ({
    signal: data.signal,
    engineOn: data.engineOn,
    power: displayPower(data),
    held: data.signal === 'stale' && data.instrumentPower !== undefined,
  }));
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
