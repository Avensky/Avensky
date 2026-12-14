import { useEffect, useRef } from "react";
import type { MenuAction } from "../../controls/inputRouting";
import { sendWorldCameraCommand, useWorldViewCamera } from "../scene/worldViewCamera";
import { useEditorPreferences } from "../state/editorPreferences";
import { useLayoutStore } from "../state/layoutStore";
import type { DetailPreference } from "../vehicles/vehicleCatalog";
import { Icon } from "./EditorArtwork";
import { WorldButton } from "./WorldEditorChrome";

const ZOOM_ID = "world-view-zoom";

function distanceLabel(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(Math.abs(value) < 10000 ? 1 : 0)} km`;
  return `${value.toFixed(Math.abs(value) < 10 ? 1 : 0)} m`;
}

/** Controller arrows adjust the focused range; other controls keep the shared focus routing. */
export function adjustWorldViewZoom(action: MenuAction) {
  if ((action !== "left" && action !== "right") || typeof document === "undefined") return false;
  const input = document.activeElement;
  if (!(input instanceof HTMLInputElement) || input.id !== ZOOM_ID || input.disabled || input.closest("[inert],[hidden]")) return false;
  const next = Math.max(0, Math.min(100, Number(input.value) + (action === "right" ? 2.5 : -2.5)));
  input.value = String(next);
  sendWorldCameraCommand({ type: "zoom-to", zoom: next / 100 });
  return true;
}

/** Camera telemetry stays in this small HUD, outside the document/editor render path. */
export function WorldViewControls({ planOnly = false, hidden, cameraOpen, disabled = false, fit, togglePanel, toggleCamera }: {
  planOnly?: boolean;
  hidden: boolean;
  cameraOpen: boolean;
  disabled?: boolean;
  fit: () => void;
  togglePanel: () => void;
  toggleCamera: () => void;
}) {
  const mode = useLayoutStore(state => state.view), camera = useLayoutStore(state => state.camera);
  const navigation = useLayoutStore(state => state.navigation);
  const detail = useEditorPreferences(state => state.detail), setDetail = useEditorPreferences(state => state.setDetail);
  const snapshot = useWorldViewCamera(state => state.view);
  const isPlan = planOnly || mode === "plan";
  const view = snapshot?.kind === (isPlan ? "plan" : "3d") ? snapshot : null;
  const range = useRef<HTMLInputElement>(null), holding = useRef(false);
  const zoom = view?.zoom ?? 0;
  // The camera publishes at a bounded rate. Leave a held native slider under
  // the finger; wheel, pinch, preset and controller changes still synchronize it.
  useEffect(() => { holding.current = false; }, [isPlan, disabled]);
  useEffect(() => { if (range.current && !holding.current) range.current.value = String(Math.round(zoom * 1000) / 10); }, [zoom, isPlan, disabled]);
  const metric = isPlan ? "Plan width" : "View height";
  const measurement = isPlan ? view?.value : view?.height;
  const description = isPlan ? "Visible plan width in authored game metres" : "Camera height above its focus, in authored game metres";
  const stop = view?.stops.find(candidate => Math.abs(candidate.zoom - zoom) < .001)?.id ?? "custom";
  const angle = (next: "iso" | "top") => {
    if (planOnly) return;
    const state = useLayoutStore.getState();
    if (state.view === "3d" && state.camera === next) return;
    useLayoutStore.setState({ view: "3d", camera: next, cameraRevision: state.cameraRevision + 1 });
  };
  return <section className="ww-view-controls ww-view-hud" aria-label="World view" inert={disabled} data-expanded={cameraOpen} data-controller-form>
    <div className="ww-view-summary">
      <div className="ww-view-metric" title={description}>
        <small>{metric}</small><output aria-label={description} aria-live="off">{distanceLabel(measurement)}</output>
      </div>
      <label className="ww-view-choice"><span>View scale</span><select aria-label="World view scale" disabled={disabled || !view}
        value={stop} onChange={event => {
          const choice = view?.stops.find(candidate => candidate.id === event.target.value);
          if (choice) sendWorldCameraCommand({ type: "zoom-to", zoom: choice.zoom });
        }}>
        <option value="custom" disabled>{view ? "Custom" : "Opening…"}</option>
        {view?.stops.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.label}</option>)}
      </select></label>
      <label className="ww-view-choice ww-view-detail"><span>Detail</span><select aria-label="World view detail" value={detail} disabled={disabled}
        onChange={event => setDetail(event.target.value as DetailPreference)}>
        <option value="auto">Auto</option><option value="low">Low</option><option value="high">High</option>
      </select></label>
      <WorldButton label={hidden ? "Show editing panel" : "Hide editing panel"} disabled={disabled} onPress={togglePanel}>{hidden ? "Tools" : "Hide"}</WorldButton>
    </div>
    <div className="ww-view-zoom-line">
      <WorldButton label="Fit current area" disabled={disabled} onPress={fit}><Icon name="fit"/></WorldButton>
      <WorldButton label="Zoom camera out" disabled={disabled || !view || zoom <= 0} onPress={() => sendWorldCameraCommand("out")}>−</WorldButton>
      <input ref={range} id={ZOOM_ID} type="range" min="0" max="100" step=".1" defaultValue={Math.round(zoom * 1000) / 10}
        aria-label="World view zoom" aria-valuetext={view ? `${distanceLabel(view.value)} ${isPlan ? "plan width" : "from focus"}` : "Opening view"}
        title="Zoom continuously from overview to close view" disabled={disabled || !view}
        onPointerDown={() => { holding.current = true; }}
        onPointerUp={() => { holding.current = false; }} onPointerCancel={() => { holding.current = false; }}
        onBlur={() => { holding.current = false; }}
        onChange={event => sendWorldCameraCommand({ type: "zoom-to", zoom: Number(event.target.value) / 100 })}/>
      <WorldButton label="Zoom camera in" disabled={disabled || !view || zoom >= 1} onPress={() => sendWorldCameraCommand("in")}>+</WorldButton>
      <WorldButton label="Adjust world camera" disabled={disabled} selected={cameraOpen} expanded={cameraOpen} controls="world-camera-adjustments" onPress={toggleCamera}>View</WorldButton>
    </div>
    {cameraOpen && <div id="world-camera-adjustments" className="ww-camera-adjustments">
      <WorldButton label="Angled 3D world view" disabled={disabled || planOnly} selected={!isPlan && camera === "iso"} onPress={() => angle("iso")}>3D</WorldButton>
      <WorldButton label="Top-down 3D world view" disabled={disabled || planOnly} selected={!isPlan && camera === "top"} onPress={() => angle("top")}>Top</WorldButton>
      <WorldButton label="Toggle map plan" disabled={disabled} selected={isPlan}
        onPress={() => useLayoutStore.setState({ view: isPlan && !planOnly ? "3d" : "plan" })}>Plan</WorldButton>
      <WorldButton label="Pan world camera" disabled={disabled} selected={navigation === "pan"}
        onPress={() => useLayoutStore.setState({ navigation: navigation === "pan" ? "orbit" : "pan", placing: null })}><Icon name="pan"/>Pan</WorldButton>
      <WorldButton label="Orbit camera left" disabled={disabled || isPlan || camera === "top"} onPress={() => sendWorldCameraCommand("left")}>↶</WorldButton>
      <WorldButton label="Orbit camera right" disabled={disabled || isPlan || camera === "top"} onPress={() => sendWorldCameraCommand("right")}>↷</WorldButton>
      <p className="ww-view-note">View scales zoom around the current focus. {isPlan ? "Plan is a drawing view." : "Height is measured above that focus."}</p>
    </div>}
  </section>;
}
