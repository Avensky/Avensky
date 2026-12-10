import { currentRegionalScope, useRegionalStreamStore } from "../store/world/regionalStreamStore";
import "../components/menus/screenNotice.css";

/** Uses the shared compact notice presentation. A failed preload preserves
 * the admitted body and offers an explicit, bounded retry in the same world. */
export function RegionalStreamStatus() {
  const { server, local, error, reporting } = useRegionalStreamStore();
  if (!server || !currentRegionalScope(server)) return null;
  const failed = Boolean(error || (local?.failed.length && local.pending === 0));
  if (!server.held && !failed) return null;
  const boundary = server.required.length > 0 && server.required.every(id =>
    server.ready.includes(id) && local?.ready.includes(id));
  return <aside className="screen-notices" style={{ zIndex: 100001 }} aria-label="Road preparation">
    <div className="screen-notice">
      <span className="screen-notice-copy" role={failed ? "alert" : "status"} aria-live="polite">
        {failed ? "Road preparation stopped. Retry to continue."
          : boundary ? "This is the edge of the current area." : "Preparing the road ahead…"}
      </span>
      {failed && local && <button type="button" className="screen-notice-clear" disabled={reporting}
        onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }}
        onPointerUp={event => event.stopPropagation()}
        onClick={event => { event.stopPropagation(); local.retry(); }}>Retry</button>}
    </div>
  </aside>;
}
