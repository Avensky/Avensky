import { KitCard, KitGrid } from "./KitCard";
import { RideArt } from "./RunningGearArt";
import { garageHeight } from "./vehiclePerformance";
import { useState, useSyncExternalStore } from "react";
import { fittedSetting, installSuspension, rideFor, saveRide, ridePresets, subscribeRide, type Ride } from "../../net/rideSetup";
import { airModes, airPresetFor, hydraulicPresetFor, roadHeightMM, suspensionSettings } from "../../net/suspensionKits";

const fields: [keyof Ride, string][] = [
  ["height", "Ride height"], ["spring", "Spring rate"],
  ["compression", "Compression"], ["rebound", "Rebound"],
  ["front", "Front anti-roll"], ["rear", "Rear anti-roll"],
];

export function RideControls({ vehicle, speedUnit }: { vehicle: string; speedUnit: "kmh" | "mph" }) {
  const [temporary, setTemporary] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const ride = useSyncExternalStore(subscribeRide, () => rideFor(vehicle));
  const fitted = useSyncExternalStore(subscribeRide, () => fittedSetting(vehicle));
  const air = airPresetFor(vehicle, fitted);
  const hydraulic = hydraulicPresetFor(vehicle, fitted);
  const height = roadHeightMM(vehicle, fitted, ride);
  return <fieldset className="ride-setup">
    <legend>Spring and damper presets</legend>
    <KitGrid label="Suspension presets">
      {Object.entries(ridePresets).map(([title, setup]) => {
        const selected = fields.every(([k]) => setup[k] === ride[k]) && !air && !hydraulic;
        const badge = title==="Baja" ? "Firm · +20 mm" : title==="Rally" ? "Soft · +20 mm" :
          title==="Circuit" ? "Firm · −10 mm" : "Factory";
        return <KitCard key={title} data-ride-preset={title} label={title} badge={badge}
          picture={<RideArt preset={title}/>} fitted={selected} aria-pressed={selected}
          onPress={()=>setTemporary(!saveRide(vehicle, setup))}/>;
      })}
    </KitGrid>
    <button type="button" data-controller-row className="ride-adjust-toggle" aria-expanded={adjusting}
      onClick={() => setAdjusting(value => !value)}>{adjusting ? "Hide adjustments" : "Fine-tune suspension"}</button>
    {adjusting && fields.map(([field, name]) => {
      const step = ride[field];
      const index = field === "height" && air ? airModes.indexOf(air) : -1;
      const change = (delta: number) => {
        if (index < 0) return setTemporary(!saveRide(vehicle, { ...ride, [field]: step + delta }));
        const next = airModes[index + delta];
        if (next) setTemporary(!installSuspension(vehicle, next));
      };
      return <div key={field} className="ride-adjust" data-controller-row>
        <span>{name}</span>
        <button type="button" aria-label={"Decrease " + name} disabled={index < 0 ? step <= -2 : index === 0} onClick={() => change(-1)}>−</button>
        <output aria-label={name}>{step > 0 ? "+" : ""}{field === "height" ? garageHeight(height, speedUnit) : `${step * 10}%`}</output>
        <button type="button" aria-label={"Increase " + name} disabled={index < 0 ? step >= 2 : index === airModes.length - 1} onClick={() => change(1)}>+</button>
      </div>;
    })}
    {adjusting && air && <small>Ride height cycles through air settings. Changing a rate returns to manual suspension.</small>}
    {adjusting && hydraulic && <small>{suspensionSettings[hydraulic].label} at rest. Manual adjustments replace hydraulics.</small>}
    <small>Changes suspension only. The tire compound stays fitted.</small>
    {temporary && <small role="status">Saved for this session only.</small>}
  </fieldset>;
}
