import { useGarageDrive } from "./garageDriveStore";
import { PreviewToolButton } from "./PreviewToolButton";

export function PreviewVisibilityToggle({ hidden: override, onToggle, className = "", faceClassName }: {
  hidden?: boolean;
  onToggle?: () => void;
  className?: string;
  faceClassName?: string;
} = {}) {
  const garageHidden = useGarageDrive(state => state.panelsHidden);
  const hidden = override ?? garageHidden;
  const label = hidden ? "Show interface" : "Hide interface";
  const icon = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
    {hidden && <path d="m4 3 16 18" />}
  </svg>;
  return <PreviewToolButton className={`garage-hide-toggle ${className}`.trim()} label={label} aria-pressed={hidden}
    onClick={onToggle ?? (() => useGarageDrive.setState({ panelsHidden: !hidden }))}>
    {faceClassName ? <span className={faceClassName}>{icon}</span> : icon}
  </PreviewToolButton>;
}
