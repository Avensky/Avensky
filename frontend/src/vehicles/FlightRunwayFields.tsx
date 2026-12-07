import type { useFlightRunways } from "./useFlightRunways";

export function FlightRunwayFields({choices,busy}:{choices:ReturnType<typeof useFlightRunways>;busy:boolean}) {
  const {runways,departure,arrivals,arrival,setDepartureId,setArrivalId}=choices;
  if(!departure || !arrival) return null;
  return <>
    <label>Departure runway<select value={departure.id} disabled={busy} onChange={e=>setDepartureId(e.target.value)}>
      {runways.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
    </select></label>
    <label>Arrival runway<select value={arrival.id} disabled={busy} onChange={e=>setArrivalId(e.target.value)}>
      {arrivals.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
    </select></label>
  </>;
}
