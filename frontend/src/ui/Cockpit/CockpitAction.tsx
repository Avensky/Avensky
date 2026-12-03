import { useCallback, useRef, type ButtonHTMLAttributes, type PointerEvent } from "react";
import { canDrive } from "../../controls/inputRouting";
import { useControlRelease } from "../../controls/useControlRelease";

/** A physical cockpit surface only activates on a deliberate click/tap or
 * keyboard/controller confirmation. Hover, focus and a dragged/cancelled press
 * cannot open a foreground page. */
export function CockpitAction({ onActivate, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  onActivate: () => void;
}) {
  const press = useRef<{ id: number; x: number; y: number; cancelled: boolean; released: boolean } | null>(null);
  const cancel = useCallback(() => { if (press.current) press.current.cancelled = true; }, []);
  useControlRelease(cancel);
  const cancelPointer = (event: PointerEvent<HTMLButtonElement>) => {
    if (press.current?.id === event.pointerId && !press.current.released) cancel();
  };
  return <button {...props} type="button"
    onPointerDown={event => {
      event.preventDefault(); event.stopPropagation();
      if (event.button !== 0 || !canDrive() || (press.current && !press.current.released && !press.current.cancelled)) return;
      press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, cancelled: false, released: false };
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
      if (start?.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 8) cancel();
      start.released = true;
    }}
    onBlur={cancel}
    onClick={event => {
      event.preventDefault(); event.stopPropagation();
      const start = press.current;
      const fromPointer = event.detail !== 0 || ("pointerType" in event.nativeEvent && Boolean(event.nativeEvent.pointerType));
      const differentPointer = "pointerId" in event.nativeEvent && event.nativeEvent.pointerId !== start?.id;
      if (fromPointer && (!start?.released || differentPointer)) return;
      press.current = null;
      if (!canDrive() || (fromPointer && start?.cancelled)) return;
      onActivate();
    }}
    onKeyDown={event => {
      if (event.key !== " " && event.key !== "Enter") { props.onKeyDown?.(event); return; }
      event.preventDefault(); event.stopPropagation();
      press.current = null;
      if (!event.repeat && canDrive()) onActivate();
    }}
    onKeyUp={event => {
      if (event.key === " " || event.key === "Enter") { event.preventDefault(); event.stopPropagation(); }
      else props.onKeyUp?.(event);
    }} />;
}
