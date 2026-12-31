import type {MirrorSide} from "./cabinControls";
import { useId, useState } from "react";
import { CAMERA_FIELDS, boundedCameraValue, cameraValue, type CameraField, type CameraPlacement } from "./cameraPlacement";
import "./cameraPlacement.css";

type Section = "aim" | "position" | "framing" | "mirrors";
const sections: { id: Section; label: string; fields: CameraField[] }[] = [
  { id: "aim", label: "Aim", fields: ["yaw", "pitch", "roll"] },
  { id: "position", label: "Position", fields: ["x", "y", "z"] },
  { id: "framing", label: "Framing", fields: ["frameX", "frameY"] },
  { id: "mirrors", label: "Mirrors", fields: [] },
];

function PlacementField({ field, profile, disabled, onChange }: {
  field: CameraField; profile: CameraPlacement; disabled: boolean;
  onChange: (profile: CameraPlacement) => void;
}) {
  const id = useId(), spec = CAMERA_FIELDS[field], value = cameraValue(profile, field);
  const change = (next: number) => {
    if (!disabled && Number.isFinite(next)) onChange({ ...profile,
      [field]: Math.round(boundedCameraValue(field, next, value) * 1000) / 1000 });
  };
  const formatted = value.toFixed(spec.unit === "m" ? 2 : spec.step < 1 ? 1 : 0);
  return <div className="camera-placement-field">
    <label htmlFor={id}>{spec.label}</label>
    <output htmlFor={id}>{formatted}<small>{spec.unit}</small></output>
    <div className="camera-placement-stepper">
      <button type="button" disabled={disabled || value <= spec.min} aria-label={`Decrease ${spec.label.toLowerCase()}`}
        onClick={() => change(value - spec.step)}>−</button>
      <input id={id} type="range" role="slider" aria-disabled={disabled} aria-label={spec.label}
        aria-valuemin={spec.min} aria-valuemax={spec.max} aria-valuenow={value}
        aria-valuetext={`${formatted} ${spec.unit}`} disabled={disabled}
        min={spec.min} max={spec.max} step={spec.step} value={value}
        onChange={event => change(Number(event.currentTarget.value))}
        onKeyDown={event => {
          const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
          if (direction === undefined && event.key !== "Home" && event.key !== "End") return;
          event.preventDefault(); event.stopPropagation();
          change(event.key === "Home" ? spec.min : event.key === "End" ? spec.max : value + direction! * spec.step);
        }} />
      <button type="button" disabled={disabled || value >= spec.max} aria-label={`Increase ${spec.label.toLowerCase()}`}
        onClick={() => change(value + spec.step)}>+</button>
    </div>
  </div>;
}

/** Reused by the driving inspector and World Builder. It owns no vehicle,
 * persistence, input packet, camera or scene; its caller owns the live draft. */
export function CameraPlacementControls({ profile, onChange, disabled = false, approach = false, steering = false, mirrors = [] }: {
  profile: CameraPlacement; onChange: (profile: CameraPlacement) => void;
  disabled?: boolean; approach?: boolean; steering?: boolean; mirrors?: readonly MirrorSide[];
}) {
  const [section, setSection] = useState<Section>("aim");
  const [selected,setMirror] = useState<MirrorSide>("center");
  const mirror = mirrors.includes(selected) ? selected : mirrors[0] ?? "center";
  const active = sections.find(item => item.id === section && (mirrors.length || section !== "mirrors")) ?? sections[0];
  return <div className="camera-placement-controls">
    <PlacementField field="fov" profile={profile} disabled={disabled} onChange={onChange} />
    <nav className="camera-placement-sections" aria-label="Camera adjustments">
      {sections.filter(item => mirrors.length || item.id !== "mirrors").map(item => <button key={item.id} type="button" aria-pressed={item.id === active.id}
        onClick={() => setSection(item.id)}>{item.label}</button>)}
    </nav>
    {active.id === "mirrors" && <nav className="camera-placement-sections" aria-label="Choose mirror">
      {mirrors.map(side=><button key={side} type="button" aria-pressed={mirror===side}
        onClick={()=>setMirror(side)}>{side[0].toUpperCase()+side.slice(1)}</button>)}
    </nav>}
    <div className="camera-placement-fields" aria-label={`${active.label} adjustments`}>
      {steering && section === "framing" && <PlacementField field="wheelHeight" profile={profile} disabled={disabled} onChange={onChange} />}
      {steering && section === "framing" && <PlacementField field="wheelTilt" profile={profile} disabled={disabled} onChange={onChange} />}
      {active.id === "mirrors" && <>
        <PlacementField field={`${mirror}MirrorYaw`} profile={profile} disabled={disabled} onChange={onChange} />
        <PlacementField field={`${mirror}MirrorPitch`} profile={profile} disabled={disabled} onChange={onChange} />
        <button type="button" disabled={disabled} onClick={()=>onChange({...profile,[`${mirror}MirrorYaw`]:0,[`${mirror}MirrorPitch`]:0})}>Reset this mirror</button>
      </>}
      {active.fields.map(field => <PlacementField key={field} field={field} profile={profile} disabled={disabled} onChange={onChange} />)}
      {approach && section === "position" && <PlacementField field="duration" profile={profile} disabled={disabled} onChange={onChange} />}
    </div>
    {section === "framing" && <p className="camera-placement-help">{steering ? "Height raises or lowers the physical wheel. Frame controls move the whole view." : "Move the frame without changing the seat."}</p>}
  </div>;
}
