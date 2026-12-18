import { useEffect, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { repairSample } from "../generation/dealerPlans";

export function RepairPreview({ car, leave }: { car: string; leave: () => void }) {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const sample = repairSample(elapsed);
  useEffect(() => {
    if (!running || sample.finished) return;
    const start = performance.now();
    const id = window.setInterval(() => setElapsed((performance.now()-start)/1000), 100);
    return () => window.clearInterval(id);
  }, [running, sample.finished]);

  return <section className="ww-route" aria-label="Workshop demonstration">
    <strong>{car} · Repair bay</strong>
    <p className="ww-route-note">The display car is parked in the service zone. Try an eight-second repair on a sample vehicle.</p>
    <label className="ww-field">Health · {Math.round(sample.health)}%
      <progress value={sample.health} max={100}/></label>
    <label className="ww-field">Condition · {Math.round(sample.condition)}%
      <progress value={sample.condition} max={100}/></label>
    <span>Cooling · {Math.round(sample.cooling)} °C drop</span>
    {sample.finished ? <p role="status">Service complete. Ready for pickup.</p>
      : !running && <WorldButton className="ww-primary" onPress={() => setRunning(true)}>Start demo repair</WorldButton>}
    <p className="ww-note">Preview only. No charge or changes to your own car, fuel or nitrous.</p>
    <WorldButton onPress={leave}>Back to the showroom</WorldButton>
  </section>;
}
