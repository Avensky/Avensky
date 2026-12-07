import { useState } from "react";
import type { WorldLayout } from "../worldBuilder/document/layoutDocument";
import type { PracticePlan } from "./flightPracticeSession";

export function useFlightRunways(layout:WorldLayout|null|undefined, enabled:boolean) {
  const [departureId,setDepartureId]=useState("");
  const [arrivalId,setArrivalId]=useState("");
  const runways=enabled && layout && !layout.repeat?
    layout.objects.filter(o=>o.solid && o.piece==="runway" && o.size[2]>=170):[];
  const departure=runways.find(o=>o.id===departureId)??runways[0];
  const arrivals=runways.filter(o=>o.id!==departure?.id);
  const arrival=arrivals.find(o=>o.id===arrivalId)??arrivals[0];
  const plan=(mapId:string,vehicle:string):Omit<PracticePlan,"room">|null=>departure && arrival?{
    mapId,vehicle,from:departure.id,to:arrival.id,
    fromName:departure.name.split(" · ")[0],toName:arrival.name.split(" · ")[0],
  }:null;
  return {runways,departure,arrivals,arrival,setArrivalId,setDepartureId,plan};
}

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
