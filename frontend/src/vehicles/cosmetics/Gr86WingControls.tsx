import { useEffect } from "react";
import { GameButton } from "../../components/GameButton";
import { chooseGr86Wing, gr86WingSource, useGr86WingPreview } from "../../game/preview/gr86WingPreview";
import { otherGr86Wing, type Gr86WingId } from "../tools/gr86Wing";

export function Gr86WingControls({id}: {id: Gr86WingId}) {
  const preview = useGr86WingPreview(s => s.preview?.id === id ? s.preview : null);
  const other = otherGr86Wing(id);
  const ready = !!preview && preview.status !== "unavailable";
  useEffect(() => () => chooseGr86Wing(id, "factory"), [id]);
  return <details className="work-print" name="trial-finish" onToggle={event => {
    if (!event.currentTarget.open) chooseGr86Wing(id, "factory");
  }}>
    <summary>Shared rear aero</summary>
    <div className="look-menu" role="group" aria-label="GR86 rear aero preview" data-controller-row data-controller-columns="2">
      <GameButton variant="menu" disabled={!preview || preview.choice === "factory"}
        aria-pressed={!preview || preview.choice === "factory"} onPress={()=>chooseGr86Wing(id,"factory")}>Original</GameButton>
      <GameButton variant="menu" disabled={!ready || preview?.choice === "removed"}
        aria-pressed={preview?.choice === "removed" && preview.status === "applied"}
        onPress={()=>chooseGr86Wing(id,"removed")}>Remove wing</GameButton>
      {other && <GameButton variant="menu" disabled={!ready || !gr86WingSource(other) || preview?.choice === other}
        aria-pressed={preview?.choice === other && preview.status === "applied"}
        onPress={()=>chooseGr86Wing(id,other)}>{other.endsWith("wide") ? "Xeno wide wing" : "Xeno RZ wing"}</GameButton>}
    </div>
    <small role="status">{preview?.status === "loading" ? "Loading compatible part…" :
      preview?.status === "unavailable" ? "Fit unavailable; original retained. Restore to retry." :
      "Inspection only. Original restored when leaving."}</small>
  </details>;
}

