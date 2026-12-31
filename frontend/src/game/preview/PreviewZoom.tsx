import { PREVIEW_ZOOM_LEVELS, usePreviewZoom } from "./previewZoomStore";
import { PreviewVisibilityToggle } from "./PreviewVisibilityToggle";
import { PreviewZoomSlider } from "./PreviewZoomSlider";

export function PreviewZoom({ visibilityToggle = false, vertical = false }: { visibilityToggle?: boolean; vertical?: boolean }) {
  const level = usePreviewZoom(state => state.level);
  const last = PREVIEW_ZOOM_LEVELS.length - 1;
  const setLevel = (level: number, button?: HTMLButtonElement) => {
    // Hitting either limit disables the pressed button. Keep controller focus
    // on the same rail so a subsequent press can't activate a vehicle action.
    if (vertical && button && button === document.activeElement && (level === 0 || level === last)) {
      button.parentElement?.querySelector<HTMLInputElement>(".preview-zoom-slider")?.focus({preventScroll:true});
    }
    usePreviewZoom.setState({ level });
  };
  const percent = `${Math.round(PREVIEW_ZOOM_LEVELS[level] * 100)}%`;
  const zoomOut = <button type="button" className="menu-control" aria-label="Zoom vehicle out" disabled={level === 0}
    onClick={event => setLevel(level - 1, event.currentTarget)}>−</button>;
  const reset = <button type="button" className="menu-control preview-zoom-reset" aria-label="Reset vehicle zoom" disabled={level === 0}
    onClick={event => setLevel(0, event.currentTarget)}>{percent}</button>;
  const zoomIn = <button type="button" className="menu-control" aria-label="Zoom vehicle in" disabled={level === last}
    onClick={event => setLevel(level + 1, event.currentTarget)}>+</button>;
  return <div className={`hero-preview-zoom${vertical ? " hero-preview-zoom--vertical" : ""}`} role="group"
    aria-label="Vehicle preview zoom" data-vehicle-zone={vertical ? "zoom" : undefined}
    data-controller-row data-controller-columns={vertical ? 1 : undefined}>
    {vertical ? <>
      {zoomIn}
      <PreviewZoomSlider label="Zoom vehicle" min={0} max={last} step={1}
        value={level} valueText={percent} onChange={setLevel} />
      {zoomOut}{reset}
    </> : <>{zoomOut}{reset}{zoomIn}</>}
    {visibilityToggle && <PreviewVisibilityToggle />}
  </div>;
}
