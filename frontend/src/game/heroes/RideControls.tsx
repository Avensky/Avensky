import { useSyncExternalStore } from "react";
import { rideFor, saveRide, stockRide, subscribeRide, type Ride } from "../../net/rideSetup";

const fields: [keyof Ride, string][] = [
  ["height", "Ride height"], ["spring", "Spring rate"],
  ["compression", "Compression"], ["rebound", "Rebound"],
  ["front", "Front anti-roll"], ["rear", "Rear anti-roll"],
];
const presets: Record<string, Ride> = {
  Stock: stockRide,
  Circuit: { height: -1, spring: 1, compression: 1, rebound: 1, front: 1, rear: 0 },
  Rally: { height: 2, spring: -2, compression: -1, rebound: 1, front: -1, rear: -1 },
};

export function RideControls({ vehicle }: { vehicle: string }) {
  const ride = useSyncExternalStore(subscribeRide, () => rideFor(vehicle));
  return <fieldset className="ride-setup">
    <legend>Suspension · Practice</legend>
    <div className="ride-presets">
      {Object.entries(presets).map(([title, setup]) => <button type="button" key={title}
        aria-pressed={fields.every(([k]) => setup[k] === ride[k])}
        onClick={() => saveRide(vehicle, setup)}>{title}</button>)}
    </div>
    {fields.map(([field, name]) => {
      const step = ride[field];
      const change = (delta: number) => saveRide(vehicle, { ...ride, [field]: step + delta });
      return <div key={field} className="ride-adjust">
        <span>{name}</span>
        <button type="button" aria-label={"Decrease " + name} disabled={step <= -2} onClick={() => change(-1)}>−</button>
        <output aria-label={name}>{step > 0 ? "+" : ""}{step * 10}{field === "height" ? " mm" : "%"}</output>
        <button type="button" aria-label={"Increase " + name} disabled={step >= 2} onClick={() => change(1)}>+</button>
      </div>;
    })}
    <small>Applies on your next fresh practice spawn. Relative to stock.</small>
  </fieldset>;
}
