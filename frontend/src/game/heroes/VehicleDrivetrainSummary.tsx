import { garageHeight } from "./vehiclePerformance";
import { type ReactNode, useSyncExternalStore } from "react";
import { buildFor, subscribeRide } from "../../net/rideSetup";
import { drivetrainProfileFor } from "./vehicleDrivetrainOptions";
import { useVehicleStudioStore } from "./vehicleStudioStore";
import { vehicleSystems } from "../../vehicles/vehicleSystems";

import type { GarageSpec } from "../../net/garageSpecs";

export function VehicleDrivetrainDiagram({ layout }: { layout: string }) {
  const marine = layout === "PROP & RUDDER";
  const tracked = layout === "TRACK DRIVE";
  const automatic = layout === "RWD → 4WD";
  const front = automatic || layout === "FWD" || tracked;
  const rear = automatic || layout === "RWD" || tracked;
  return <svg className="vehicle-drivetrain-diagram" data-auto={automatic} viewBox="0 0 90 116" role="img" aria-label={`${layout} drivetrain diagram`}>
    <path className="chassis-outline" d={marine ? "M45 4Q62 24 63 57l-5 44H32l-5-44Q28 24 45 4Z" : "M24 8Q45 1 66 8L73 30v62l-7 17H24l-7-17V30Z"} />
    {marine ? <g className="chassis-driven"><path d="M45 27v52m0 17v12m-5-4h10" /><circle cx="45" cy="87" r="8" /><path d="m40 82 10 10m0-10-10 10" /></g> : <>
      <path strokeDasharray={automatic ? "4 3" : undefined} className={front ? "chassis-driven" : "chassis-idle"} d="M20 30h50M45 30v22" />
      <path className={rear ? "chassis-driven" : "chassis-idle"} d="M20 86h50M45 62v24" />
      <rect className="chassis-engine" x="35" y="15" width="20" height="13" rx="3" />
      <rect className="chassis-driven" x="39" y="51" width="12" height="12" rx="3" />
      {tracked ? [9, 65].map(x => <rect key={x} className="chassis-driven chassis-track" x={x} y="18" width="16" height="81" rx="7" />) : [22, 78].flatMap((y, axle) => [9, 67].map(x => <g key={`${x}:${y}`} strokeDasharray={automatic && !axle ? "4 3" : undefined} className={(axle === 0 ? front : rear) ? "chassis-driven" : "chassis-idle"}><rect x={x} y={y} width="14" height="25" rx="4" /><path d={`M${x+4} ${y+3}v19m3-19v19m3-19v19`} /></g>))}
      <circle className="chassis-joint" cx="45" cy="30" r="3" /><circle className="chassis-joint" cx="45" cy="86" r="3" />
    </>}
  </svg>;
}

export function VehicleDrivetrainSummary({ id, expanded, heading, vehicle, speedUnit, weight, economy, spec, layout, damping, yawDamping }: {
  id: string; expanded: boolean; heading: ReactNode; vehicle: string; speedUnit: "kmh" | "mph"; weight: string; economy?: string; spec?: GarageSpec; layout: string; damping: number; yawDamping?: number;
}) {
  const profile = drivetrainProfileFor(vehicle);
  const savedTransmission = useVehicleStudioStore(state => state.transmissions[vehicle]);
  const transmission = savedTransmission ?? profile.defaultTransmission;
  const front = spec?.front;
  const marine = vehicleSystems(vehicle) === "marine";
  const mode = useSyncExternalStore(subscribeRide, () => buildFor(vehicle).gearbox);
  const gearbox = `${transmission === "manual" ? "MANUAL" : "AUTO"} · 6`;
  return <div className="vehicle-chassis-content">
      <VehicleDrivetrainDiagram layout={layout} />
      {marine ? <dl>
        <div data-primary><dt>THRUST</dt><dd>AHEAD / ASTERN</dd></div>
        <div data-primary><dt>STEERING</dt><dd>RUDDER</dd></div>
      </dl> : <dl>
        {transmission && <div data-primary><dt>Gearbox</dt><dd>{gearbox}</dd></div>}
        {transmission && <div data-primary><dt>Mode</dt><dd>{mode.toUpperCase()}</dd></div>}
        <div data-primary><dt>Weight</dt><dd>{weight}</dd></div>
      </dl>}
      {heading}
      <dl id={id} hidden={!expanded}>
        {marine ? <>
          <div><dt>STOPPING</dt><dd>WATER DRAG</dd></div>
          {yawDamping !== undefined && <div><dt>ANGULAR DAMPING</dt><dd>{yawDamping.toFixed(2)}</dd></div>}
        </> : <>
          {front !== undefined && <div title="Estimated front/rear static weight split from the configured axle positions"><dt>F/R SPLIT</dt><dd>{front}:{100-front}</dd></div>}
          {spec && <>
            <div><dt>DIFF</dt><dd>{spec.diff === "auto4" ? "AUTO 4WD · LSD" : spec.diff === "lsd" ? "LIMITED SLIP" : "OPEN"}</dd></div>
            <div><dt>TIRES</dt><dd>{spec.at ? "ALL-TERRAIN" : "ROAD"}</dd></div>
            <div><dt>SPRINGS</dt><dd>{spec.sag <= 75 ? "FIRM" : spec.sag >= 100 ? "SOFT" : "MEDIUM"} · {garageHeight(spec.sag, speedUnit)} SAG</dd></div>
            <div><dt>DAMPING</dt><dd>ζ {damping.toFixed(2)}</dd></div>
            <div><dt>CLEARANCE</dt><dd>{garageHeight(spec.clearance, speedUnit)}</dd></div>
          </>}
          {economy && <div><dt>ECONOMY</dt><dd>{economy}</dd></div>}
        </>}
      </dl>
    </div>;
}
