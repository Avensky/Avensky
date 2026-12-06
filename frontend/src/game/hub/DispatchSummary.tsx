import { dispatchGuide, freightDetails, type DispatchBoard } from "../../store/missions/dispatchModel";
import { formatAvenBits } from "./hubQuestModel";

export function DispatchSummary({ board }: { board: DispatchBoard }) {
  const { freight, calls } = board;
  const { receipt } = freight;
  const details = freightDetails(board);
  const flatbed = details?.offer.id === "flatbed";
  const rescue = calls.find(c => c.mine);
  const guide = dispatchGuide(board);
  return <section className="mission-work-detail" aria-label="Harbor dispatch">
    <header><h3>{guide?.title ?? "Harbor dispatch"}</h3><span className="mission-stage">{rescue
      ? `${Math.ceil(rescue.seconds)}s left` : `${calls.length} rescue ${calls.length === 1 ? "call" : "calls"}`}</span></header>
    <p>{guide?.instruction ?? "Open Dispatch to answer a call in a 4WD or haul freight in a Sierra."}</p>
    {details && <>
      <p>{details.offer.destination} · {details.job.loaded ? flatbed ? "Hitched" : "On board" : "Awaiting pickup"} · {formatAvenBits(details.offer.avb)}</p>
      {flatbed && !details.job.loaded && <p>At the tow yard, center the Sierra within 2 m of LOAD. Point the hood at the office within 12° and release the throttle.</p>}
      <p>{flatbed ? "Back the trailer deck" : "Face out of the bay and reverse"} at least {details.offer.dock.reverse_m} m into the {details.offer.dock.width} × {details.offer.dock.length} m bay.
        Finish within {details.offer.dock.angle_deg}° of straight. Pull forward to try again.</p>
      {flatbed && <p>Use small steering inputs. Finish with the whole deck inside the lines and the hitch angle at 12° or less. Stop both vehicles before delivery.</p>}
    </>}
    {receipt && <p className="mission-detail-message">Last delivery · {freight.offers.find(o => o.id === receipt.offer)?.title ?? receipt.offer} · Earned {formatAvenBits(receipt.avb)}</p>}
    <p className="mission-detail-note">If you walk more than 60 m from your car for 90 seconds, the crew takes it to the yard. Only you can reclaim it.</p>
  </section>;
}
