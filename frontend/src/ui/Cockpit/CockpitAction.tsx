import { useCallback, useRef, type ButtonHTMLAttributes, type PointerEvent } from "react";
import { canDrive } from "../../controls/inputRouting";
import { useControlRelease } from "../../controls/useControlRelease";

/** A physical cockpit surface only activates on a deliberate click/tap or
 * keyboard/controller confirmation. Hover, focus and a dragged/cancelled press
 * cannot open a foreground page. */
export function CockpitAction({ onActivate, onActivateAt, onActivateHeld, holdMs, available, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  onActivate: () => void;
  onActivateAt?: (u: number, v: number) => void;
  onActivateHeld?: () => void;
  holdMs?: () => number;
  available?: () => boolean;
}) {
  const press = useRef<{
    id: number; x: number; y: number; at: number; threshold: number;
    owner: typeof available; cancelled: boolean; released: boolean;
  } | null>(null);
  const key = useRef<{ code: string; at: number; threshold: number; owner: typeof available } | null>(null);
  const ready = () => canDrive() && available?.() !== false;
  const cancel = useCallback(() => {
    if (press.current) press.current.cancelled = true;
    key.current = null;
  }, []);
  useControlRelease(cancel);
  const cancelPointer = (event: PointerEvent<HTMLButtonElement>) => {
    if (press.current?.id === event.pointerId && !press.current.released) cancel();
  };
  return <button {...props} type="button"
    aria-keyshortcuts={onActivateHeld && !holdMs ? "Shift+Enter" : props["aria-keyshortcuts"]}
    onContextMenu={onActivateHeld ? event => { event.preventDefault(); event.stopPropagation(); } : props.onContextMenu}
    onPointerDown={event => {
      event.preventDefault(); event.stopPropagation();
      if (event.button !== 0 || !ready() || key.current || (press.current && !press.current.released && !press.current.cancelled)) return;
      press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp,
        threshold: holdMs?.() ?? 500, owner: available, cancelled: false, released: false };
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
      if (onActivateHeld && !start.cancelled && event.timeStamp - start.at >= start.threshold) {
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
      if (fromPointer && onActivateAt) {
        const { clientWidth, clientHeight } = event.currentTarget;
        if (clientWidth && clientHeight)
          onActivateAt(event.nativeEvent.offsetX / clientWidth, event.nativeEvent.offsetY / clientHeight);
      } else onActivate();
    }}
    onKeyDown={event => {
      if (event.key !== " " && event.key !== "Enter") { props.onKeyDown?.(event); return; }
      event.preventDefault(); event.stopPropagation();
      // A timed physical hold (TRAC) must take the same time on a keyboard.
      if (holdMs && onActivateHeld) {
        if (!event.repeat && !key.current && ready() && (!press.current || press.current.released || press.current.cancelled))
          key.current = { code: event.key, at: event.timeStamp, threshold: holdMs(), owner: available };
        return;
      }
      press.current = null;
      if (!event.repeat && ready()) {
        if (event.shiftKey && event.key === "Enter" && onActivateHeld) onActivateHeld();
        else onActivate();
      }
    }}
    onKeyUp={event => {
      if (event.key !== " " && event.key !== "Enter") { props.onKeyUp?.(event); return; }
      event.preventDefault(); event.stopPropagation();
      const start = key.current;
      if (start?.code !== event.key) return;
      key.current = null;
      if (!ready() || start.owner !== available) return;
      if (onActivateHeld && event.timeStamp - start.at >= start.threshold) onActivateHeld();
      else onActivate();
    }} />;
}
