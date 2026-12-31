import { useWorkEquipment } from "./workEquipmentStore";

export function WorkEquipmentControls({ id, reduced }: {id: string; reduced: boolean}) {
  const control = useWorkEquipment(state => state.command?.id === id ? state.command : undefined);
  if (!control) return null;
  return <details className="work-print" name="trial-finish">
    <summary>{control.label}</summary>
    <div data-controller-row>
      <label>Preview position
        <select key={control.id} defaultValue="0" onChange={e => control.move(Number(e.target.value), reduced)}>
          {control.stops.map(stop => <option key={stop.at} value={stop.at}>{stop.name}</option>)}
        </select>
      </label>
      <small>Rotate the vehicle to inspect the equipment.</small>
    </div>
  </details>;
}
