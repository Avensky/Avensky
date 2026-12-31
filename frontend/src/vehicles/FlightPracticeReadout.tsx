import { useFlightPractice } from "./flightPracticeSession";
import "./flightPractice.css";

export function FlightPracticeReadout() {
  const active=useFlightPractice(s=>s.active);
  if(!active) return null;
  const {reading,plan,guidance}=active;
  return <div className="regional-flight-status" aria-label="Practice flight">
    <strong>{plan.fromName} → {plan.toName}</strong>
    <span>{reading.phase==="arrived"?"Landing complete":reading.phase==="departure"?
      "Take off from the departure runway":guidance+" · land and slow on the destination runway"}</span>
  </div>;
}
