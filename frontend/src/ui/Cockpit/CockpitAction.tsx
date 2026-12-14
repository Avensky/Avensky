import { useCallback, useRef, type ButtonHTMLAttributes, type PointerEvent } from "react";
import { canDrive } from "../../controls/inputRouting";
import { useControlRelease } from "../../controls/useControlRelease";

/** A physical cockpit surface only activates on a deliberate click/tap or
 * keyboard/controller confirmation. Hover, focus and a dragged/cancelled press
 * cannot open a foreground page. */
export function CockpitAction({ onActivate, onActivateHeld, available, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  onActivate: () => void;
  onActivateHeld?: () => void;
  available?: () => boolean;
}) {
  const press = useRef<{
    id: number; x: number; y: number; at: number;
    owner: typeof available; cancelled: boolean; released: boolean;
  } | null>(null);
  const ready = () => canDrive() && available?.() !== false;
  const cancel = useCallback(() => { if (press.current) press.current.cancelled = true; }, []);
  useControlRelease(cancel);
  const cancelPointer = (event: PointerEvent<HTMLButtonElement>) => {
    if (press.current?.id === event.pointerId && !press.current.released) cancel();
  };
  return <button {...props} type="button"
    aria-keyshortcuts={onActivateHeld ? "Shift+Enter" : props["aria-keyshortcuts"]}
    onContextMenu={onActivateHeld ? event => { event.preventDefault(); event.stopPropagation(); } : props.onContextMenu}
    onPointerDown={event => {
      event.preventDefault(); event.stopPropagation();
      if (event.button !== 0 || !ready() || (press.current && !press.current.released && !press.current.cancelled)) return;
      press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp,
        owner: available, cancelled: false, released: false };
    }}
    onPointerMove={event => {
      event.stopPropagation();
      const start = press.current;
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 8) cancel();
    }}
    onPointerLeave={cancelPointer}
    onPointerCancel={event => { event.stopPropagation(); cancelPointer(event); }}
    onLostPointerCapture={cancelPointer}
    onPointerUp={event => {
      event.stopPropagation();
      const start = press.current;
      if (start?.id !== event.pointerId || start.released) return;
      if (start.owner !== available || !ready() || Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 8) cancel();
      start.released = true;
      // A mobile long press may suppress the click. Commit on release and
      // consume the contact so a subsequent click cannot also fire the tap.
      if (onActivateHeld && !start.cancelled && event.timeStamp - start.at >= 500) {
        press.current = null;
        onActivateHeld();
      }
    }}
    onBlur={cancel}
    onClick={event => {
      event.preventDefault(); event.stopPropagation();
      const start = press.current;
      const fromPointer = event.detail !== 0 || ("pointerType" in event.nativeEvent && Boolean(event.nativeEvent.pointerType));
      const differentPointer = "pointerId" in event.nativeEvent && event.nativeEvent.pointerId !== start?.id;
      if (fromPointer && (!start?.released || differentPointer)) return;
      press.current = null;
      if (!ready() || (fromPointer && (start?.cancelled || start?.owner !== available))) return;
      onActivate();
    }}
    onKeyDown={event => {
      if (event.key !== " " && event.key !== "Enter") { props.onKeyDown?.(event); return; }
      event.preventDefault(); event.stopPropagation();
      press.current = null;
      if (!event.repeat && ready()) {
        if (event.shiftKey && event.key === "Enter" && onActivateHeld) onActivateHeld();
        else onActivate();
      }
    }}
    onKeyUp={event => {
      if (event.key === " " || event.key === "Enter") { event.preventDefault(); event.stopPropagation(); }
      else props.onKeyUp?.(event);
    }} />;
}
