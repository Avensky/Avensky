import { useEffect, useRef, useState } from "react";
import { useCabinControls, mirrorSides } from "../../components/camera/cabinControls";
import { CameraPlacementControls } from "../../components/camera/CameraPlacementControls";
import {
  applyTouchCameraPreset,
  beginCameraAdjustment,
  cancelCameraAdjustment,
  changeCameraPlacement,
  resetCameraAdjustment,
  saveCameraAdjustment,
  setCameraAdjustmentMode,
  useCameraAdjustmentStore,
  watchCameraAdjustment,
} from "../../components/camera/cameraAdjustment";
import { MenuFooter, MenuFrameHeader } from "../../components/menus/MenuFrame";
import { trapMenuFocus } from "../../components/menus/menuFocus";
import { useUIStore } from "../../store/menus/uiStore";
import { starterDriverModel } from "../../utils/starterDriverCamera";
import { useCockpitNavigation } from "./panels/useCockpitNavigation";
import "../../theme/theme.css";
import "./cameraAdjustment.css";

/** The panel owns presentation only. The adjustment session owns the draft,
 * camera lifetime and guarded per-vehicle Save/Cancel behavior. */
export function CameraAdjustmentPanel() {
  const root = useRef<HTMLElement>(null);
  const session = useCameraAdjustmentStore(s => s.session);
  const [preview, setPreview] = useState(false);
  useCockpitNavigation(root, "camera");
  useEffect(() => {
    beginCameraAdjustment();
    const stop = watchCameraAdjustment();
    return () => {
      stop();
      // Tab changes and other overlays may already own the next presentation.
      // Restore the camera draft without closing their newly opened UI.
      cancelCameraAdjustment();
    };
  }, []);
  const cancel = () => {
    cancelCameraAdjustment();
    useUIStore.getState().closeOverlay();
  };
  const save = () => {
    if (saveCameraAdjustment()) useUIStore.getState().closeOverlay();
  };
  const cabin = useCabinControls();
  const available = cabin.driver === session?.playerId;
  const touchPreset = session && starterDriverModel(session.vehicleId) === "brz";
  return <div className="camera-adjustment-overlay">
    <section ref={root} className="camera-adjustment-panel menu-surface" role="dialog" aria-modal="false"
      aria-labelledby="camera-adjustment-title" onKeyDown={event => {
        trapMenuFocus(event);
        if (event.key === "Enter" || event.key === " ") event.stopPropagation();
      }}>
      <MenuFrameHeader title="CAMERA" titleId="camera-adjustment-title" eyebrow="" compact character={null}
        className="camera-adjustment-header" backAction={{ onClick: cancel, label: "Cancel camera adjustment" }}
        actions={<button type="button" className="menu-control" data-cockpit-tab="camera"
          aria-expanded={!preview} aria-controls="camera-adjustment-content"
          aria-label={preview ? "Show camera adjustment controls" : "Hide camera adjustment controls for preview"}
          onClick={() => setPreview(value => !value)}>{preview ? "Controls" : "Preview"}</button>} />
      <div className="camera-adjustment-content" id="camera-adjustment-content" hidden={preview}>
        {!preview && <>
        {session ? <>
          <nav className="camera-adjustment-modes" aria-label="Camera preview mode">
            <button type="button" aria-pressed={session.mode === "seat"}
              onClick={() => setCameraAdjustmentMode("seat")}>Seat view</button>
            <button type="button" aria-pressed={session.mode === "orbit"}
              onClick={() => setCameraAdjustmentMode("orbit")}>Orbit view</button>
          </nav>
          {session.mode === "orbit" && <p className="camera-adjustment-help" role="status">
            Drag to orbit and pinch or scroll to zoom. Return to Seat view to adjust the field of view.
          </p>}
          <CameraPlacementControls steering={Boolean(touchPreset || (available && cabin.steering))} mirrors={touchPreset ? mirrorSides : available ? cabin.sides : []} profile={session.draft} onChange={changeCameraPlacement} disabled={session.mode === "orbit"} />
          {session.mode === "seat" && <p className="camera-adjustment-help">Drag the open view to look around. {(touchPreset || (available && cabin.steering)) ? "Adjust wheel height and tilt in Framing." : "Framing moves the view without moving your seat."}</p>}
          {touchPreset && <div className="camera-adjustment-preset">
            <button type="button" disabled={session.mode === "orbit"} onClick={applyTouchCameraPreset}>Touch layout · landscape</button>
            <p>Levels the view and brings the wheel toward the lower left. Best used with the phone turned sideways.</p>
          </div>}
          <p className="camera-adjustment-help">Save applies to this vehicle in this browser. Cancel restores your previous view.</p>
        </> : <p role="status">Enter a road vehicle to adjust the driver camera.</p>}
        <div className="camera-adjustment-context">
          <span>{session ? session.vehicleId.replaceAll("-", " ").toUpperCase() : "DRIVER VIEW"}</span>
          <button type="button" className="menu-control"
            onClick={() => useUIStore.getState().setCockpitTab("brightness")}>Dashboard</button>
        </div>
        </>}
      </div>
      <MenuFooter className="camera-adjustment-actions">
        <button type="button" disabled={!session} onClick={() => {
          resetCameraAdjustment();
          setCameraAdjustmentMode("seat");
        }}>Reset</button>
        <button type="button" onClick={cancel}>Cancel</button>
        <button type="button" className="camera-adjustment-save" disabled={!session} onClick={save}>Save view</button>
      </MenuFooter>
    </section>
  </div>;
}
