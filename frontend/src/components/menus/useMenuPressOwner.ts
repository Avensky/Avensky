import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type UIEvent } from "react";

const PRESS_TARGET = 'button, [role="button"], [role="tab"]';

const TAP_SLOP_PX = 8;
type ScrollPress = { id: number; owner: Element; x: number; y: number; cancelled: boolean };

function movedFromPress(press: ScrollPress, event: PointerEvent) {
  return Math.hypot(event.clientX - press.x, event.clientY - press.y) >= TAP_SLOP_PX;
}

function cancelPress(press: ScrollPress) {
  press.cancelled = true;
  press.owner.removeAttribute("data-pressing");
}

/** A release belongs to the control that received its press, even across menus. */
export function useMenuPressOwner(scrollableControls?: string) {
  const pressTarget = scrollableControls ? PRESS_TARGET + ', summary, input[type="color"]' : PRESS_TARGET;
  const scrollPress = useRef<ScrollPress | null>(null);
  const pointerOwner = useRef<Element | null>(null);
  const keyboardOwner = useRef<EventTarget | null>(null);

  return {
    onPointerDownCapture(event: PointerEvent<HTMLElement>) {
      const owner = event.button === 0
        ? (event.target as Element).closest(pressTarget)
        : null;
      pointerOwner.current = owner;
      const press = scrollPress.current;
      if (press && press.id !== event.pointerId && event.pointerType !== "mouse") {
        cancelPress(press);
        pointerOwner.current = null;
        return;
      }
      scrollPress.current = scrollableControls && owner?.closest(scrollableControls)
        && (event.pointerType === "touch" || event.pointerType === "pen")
        ? { id: event.pointerId, owner, x: event.clientX, y: event.clientY, cancelled: false }
        : null;
    },
    onPointerMoveCapture(event: PointerEvent<HTMLElement>) {
      const press = scrollPress.current;
      if (press && !press.cancelled && press.id === event.pointerId && movedFromPress(press, event)) cancelPress(press);
    },
    onScrollCapture(event: UIEvent<HTMLElement>) {
      const press = scrollPress.current;
      if (press && (event.target as Element).contains(press.owner)) cancelPress(press);
    },
    onPointerUpCapture(event: PointerEvent<HTMLElement>) {
      if (!scrollableControls || (event.pointerType !== "touch" && event.pointerType !== "pen")) return;
      const owner = (event.target as Element).closest(pressTarget);
      const press = scrollPress.current;
      if (!press && !owner?.closest(scrollableControls)) return;
      if (press?.id === event.pointerId) scrollPress.current = null;
      if (!press || press.cancelled || press.id !== event.pointerId || press.owner !== owner || movedFromPress(press, event)) {
        // Native buttons activate on click, while GameButton activates on release.
        pointerOwner.current = null;
        event.preventDefault();
      }
    },
    onPointerCancelCapture(event: PointerEvent<HTMLElement>) {
      if (scrollPress.current?.id === event.pointerId) scrollPress.current = null;
      pointerOwner.current = null;
    },
    onClickCapture(event: MouseEvent<HTMLElement>) {
      const native = event.nativeEvent;
      // Controller/assistive clicks have no pointer. Some touch clicks have zero detail.
      if (event.detail === 0 && !("pointerType" in native && native.pointerType)) return;
      const owner = pointerOwner.current;
      pointerOwner.current = null;
      if (owner !== (event.target as Element).closest(pressTarget)) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    onKeyDownCapture(event: KeyboardEvent<HTMLElement>) {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (event.repeat) {
        event.preventDefault();
        event.stopPropagation();
      } else keyboardOwner.current = event.target;
    },
    onKeyUpCapture(event: KeyboardEvent<HTMLElement>) {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (keyboardOwner.current !== event.target) {
        event.preventDefault();
        event.stopPropagation();
      }
      keyboardOwner.current = null;
    },
  };
}
