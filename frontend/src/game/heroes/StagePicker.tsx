import catalog from "../../../../avenlab-server/src/assets/vehicle-mods.json";
import { getPerformanceReadouts, getVehicleStockPerformance, type VehiclePerformanceSummary } from "./vehiclePerformance";
import { VehicleGarageIcon } from "./VehicleGarageIcon";

type Unit = "kmh" | "mph";

// Compare the displayed game estimates, including caps, grip limits and the chosen units.
function measurements(vehicle: string, summary: VehiclePerformanceSummary, unit: Unit) {
  const rows: { key: string; label: string; valueText: string }[] = getPerformanceReadouts(summary, unit, vehicle);
  const cooling = getVehicleStockPerformance(vehicle).cooling_multiplier ?? 1;
  rows.push({ key: "cooling_multiplier", label: "COOLING", valueText: Math.round(100 * (summary.cooling_multiplier ?? cooling) / cooling) + "%" });
  if (summary.angular_damping !== undefined) rows.push({ key: "angular_damping", label: "YAW DAMPING", valueText: summary.angular_damping.toFixed(2) });
  return rows;
}

export function StagePicker({ vehicle, part, speedUnit, current, proposed, installed, max, choice, select, apply }: {
  vehicle: string; part: keyof typeof catalog; speedUnit: Unit;
  current: VehiclePerformanceSummary; proposed: VehiclePerformanceSummary;
  installed: number; max: number; choice: number; select: (stage: number) => void; apply: () => void;
}) {
  const before = measurements(vehicle, current, speedUnit);
  const after = measurements(vehicle, proposed, speedUnit);
  const label = (stage: number) => stage ? `Stage ${stage}` : "Stock";
  return <div className="stage-picker" data-compare={part}>
    <div className="stage-options" role="group" aria-label="Compare stages" data-controller-row>
      {Array.from({ length: max + 1 }, (_, n) => <button type="button" key={n}
        aria-pressed={choice === n} data-stage-selected={choice === n}
        data-installed={installed === n} onClick={() => select(n)}>{label(n)}</button>)}
    </div>
    <div className="stage-comparison" aria-live="polite" aria-atomic="true">
      <div><span>Estimates</span><span>Installed</span><span>Preview</span></div>
      {after.map(({ key, label, valueText }) => {
        const old = before.find(row => row.key === key)?.valueText;
        if (!(key in catalog[part].effects) && valueText === old) return null;
        return <div key={key} data-changed={old !== valueText}>
          <span><VehicleGarageIcon name={key} />{label}</span><span>{old}</span><strong>{valueText}</strong>
        </div>;
      })}
    </div>
    <div data-controller-row><button type="button" className="apply-stage" disabled={choice === installed} onClick={apply}>
      {choice === installed ? `${label(choice)} installed` : choice ? `Install stage ${choice}` : "Return part to stock"}
    </button></div>
  </div>;
}
