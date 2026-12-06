import { dispatchGuide, freightDetails, type DispatchBoard } from "../../store/missions/dispatchModel";
import { formatAvenBits } from "./hubQuestModel";

export function DispatchSummary({ board }: { board: DispatchBoard }) {
  const { freight, calls } = board;
  const { receipt } = freight;
  const details = freightDetails(board);
  const flatbed = details?.offer.id === "flatbed";
  const rescue = calls.find(c => c.mine);
  const guide = dispatchGuide(board);
  const transport = board.transport;
  const tow = transport?.active;
  const city = board.parking_tow;
  return <section className="mission-work-detail" aria-label="Harbor dispatch">
    <header><h3>{guide?.title ?? "Harbor dispatch"}</h3><span className="mission-stage">{city?.active ? "City tow" : tow ? (tow.stage === "loaded" ? "On flatbed" : "Awaiting consent") : rescue
      ? `${Math.ceil(rescue.seconds)}s left` : `${calls.length} rescue ${calls.length === 1 ? "call" : "calls"}`}</span></header>
    <p>{guide?.instruction ?? "Open Dispatch to answer a call in a 4WD or haul freight in a Sierra."}</p>
    {transport?.eligible && !tow && !city?.active && <p>Stop your Sierra within 16 m of a driver’s car to offer flatbed transport. Leave room behind the truck.</p>}
    {details && <>
      <p>{details.offer.destination} · {details.job.loaded ? flatbed ? "Hitched" : "On board" : "Awaiting pickup"} · {formatAvenBits(details.offer.avb)}</p>
      {flatbed && !details.job.loaded && <p>At the tow yard, center the Sierra within 2 m of LOAD. Point the hood at the office within 12° and release the throttle.</p>}
      <p>{flatbed ? "Back the trailer deck" : "Face out of the bay and reverse"} at least {details.offer.dock.reverse_m} m into the {details.offer.dock.width} × {details.offer.dock.length} m bay.
        Finish within {details.offer.dock.angle_deg}° of straight. Pull forward to try again.</p>
      {flatbed && <p>Use small steering inputs. Finish with the whole deck inside the lines and the hitch angle at 12° or less. Stop both vehicles before delivery.</p>}
    </>}
    {receipt && <p className="mission-detail-message">Last delivery · {freight.offers.find(o => o.id === receipt.offer)?.title ?? receipt.offer} · Earned {formatAvenBits(receipt.avb)}</p>}
    {city && !city.active && !city.warning && !tow && <p className="mission-detail-note">Use a marked parking space when leaving your car. Unattended cars can be listed after 30 s at a hydrant or in traffic, 60 s at a red curb or a breakdown, and 90 s elsewhere outside legal parking.</p>}
    {!city && !tow && <p className="mission-detail-note">If you walk more than 60 m from your car for 90 seconds, the crew takes it to the yard. Only you can reclaim it.</p>}
  </section>;
}
