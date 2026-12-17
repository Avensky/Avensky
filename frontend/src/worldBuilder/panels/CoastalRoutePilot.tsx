import { useEffect, useRef, useState } from "react";
import { useUIStore } from "../../store/menus/uiStore";
import { useSocialStore } from "../../store/social/socialStore";
import { WorldButton, WorldGeometryPicture } from "../components/WorldEditorChrome";
import { parseLayout } from "../document/layoutDocument";
import type { MapDocument } from "../document/mapDocument";
import { prepareCoastalRoutePilot, type CoastalRoutePilot as PreparedRoute } from "../state/coastalRoutePilot";
import "./excavationTools.css";

export function CoastalRoutePilot({ action }: {
  action: (mode: "drive" | "draft", map: MapDocument) => Promise<void>;
}) {
  const [route, setRoute] = useState<PreparedRoute>();
  const [busy, setBusy] = useState(false), [status, setStatus] = useState("");
  const mounted = useRef(false);
  const screen = useUIStore(state => state.screen);
  const mode = useSocialStore(state => state.view?.alpha?.active?.mode);
  const liveEditor = screen === "sandbox" && mode === "editor";
  useEffect(() => {
    mounted.current = true;
    void prepareCoastalRoutePilot().then(value => {
      if (mounted.current) setRoute(value);
    }).catch(error => {
      if (mounted.current) setStatus(error instanceof Error ? error.message : "The coastal route could not be prepared.");
    });
    return () => { mounted.current = false; };
  }, []);
  async function run(next: "drive" | "draft") {
    if (!route || busy) return;
    setBusy(true); setStatus("");
    try { await action(next, route.map); }
    catch (error) {
      if (mounted.current) setStatus(error instanceof Error ? error.message : "The coastal route could not be opened.");
    } finally { if (mounted.current) setBusy(false); }
  }
  const report = route?.report;
  return <div className="ww-route">
    {route && <div style={{ height: "clamp(148px,29vh,254px)" }}>
      <WorldGeometryPicture objects={parseLayout(route.map.authored_layout, route.map.map_id).objects}
        label="Coastal route from the harbor through the bluffs to the hillside"/>
    </div>}
    <p>Follow the low coastal road past cliffs and sandy beach stops, with hills and marsh fields inland. Turn around at either end to drive back.</p>
    {report && <>
      <div className="ww-route-summary"><strong>{(report.routeLengthM / 1000).toFixed(2)} km each way</strong>
        <span>{report.minRoadElevationM.toFixed(0)}–{report.maxRoadElevationM.toFixed(1)} m above the ocean</span></div>
      <dl className="ww-route-checks" aria-label="Coastal route measurements">
        <div><dt>Steepest grade</dt><dd>{report.maxGradePercent.toFixed(1)}%</dd></div>
        <div><dt>Road width</dt><dd>{report.minWidthM.toFixed(1)} m minimum</dd></div>
        <div><dt>Beach stops</dt><dd>{report.restStopCount} connected pull-offs</dd></div>
        <div><dt>Inland hills</dt><dd>{report.ridgeReliefM.toFixed(0)} m of relief</dd></div>
        <div><dt>Road connections</dt><dd>{report.joinCount} checked · {report.navigableBothDirections ? "both directions" : "needs review"}</dd></div>
      </dl>
    </>}
    <WorldButton className="ww-primary" disabled={!route || busy || !report?.navigableBothDirections}
      onPress={() => void run("drive")}>{busy ? "Opening coastal route…" : "Drive verified route"}</WorldButton>
    <p className="ww-route-note">Drive uses the original course in your editor test session.
      {!liveEditor && " Enter the test-drive session, then reopen World Editor and choose Drive verified route."}</p>
    <WorldButton disabled={!route || busy} onPress={() => void run("draft")}>Create editable draft</WorldButton>
    <p className="ww-route-note">Create a local copy to change the roads and scenery. Use Test &amp; Save to drive your edits. Your previous project stays available in World Projects.</p>
    <span role="status">{status || (!route ? "Preparing coastal route…" : "")}</span>
  </div>;
}
