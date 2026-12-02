import { useEffect, useLayoutEffect, useState } from "react";
import "./screenNotice.css";

export const SCREEN_NOTICE_MS = 4000;
const EXIT_FADE_MS = 140;
const MAX_VISIBLE = 3;
type NoticeRole = "alert" | "status";
const visibleNotices = new Map<HTMLElement, () => void>();

/** Presentation only: clearing a hint does not cancel the action that produced it. */
export function clearScreenNotices() {
  for (const clear of [...visibleNotices.values()]) clear();
}

/** A source owns one timed line. Works in both the React game and the pre-login account portal. */
export function createScreenNotice() {
  let line: HTMLDivElement | undefined;
  let copy: HTMLSpanElement | undefined;
  let returnFocus: HTMLElement | null = null;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let expiry: Animation | undefined;
  function clear() {
    clearTimeout(timeout);
    expiry?.cancel();
    expiry = undefined;
    const host = line?.parentElement;
    if (line?.contains(document.activeElement) && returnFocus?.isConnected)
      returnFocus.focus({ preventScroll: true });
    if (line) visibleNotices.delete(line);
    line?.remove();
    line = undefined;
    copy = undefined;
    returnFocus = null;
    if (host && !host.childElementCount) host.remove();
  }
  function show(message: string, role: NoticeRole = "status", label?: string) {
    if (!message) { clear(); return; }
    clearTimeout(timeout);
    let host = document.querySelector<HTMLElement>(".screen-notices");
    if (!host) {
      host = document.createElement("aside");
      host.className = "screen-notices";
      host.setAttribute("aria-label", "Notifications");
      (document.fullscreenElement ?? document.body).append(host);
    }
    if (!line) {
      line = document.createElement("div");
      line.className = "screen-notice";
      copy = document.createElement("span");
      copy.className = "screen-notice-copy";
      copy.setAttribute("aria-atomic", "true");
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "screen-notice-clear";
      dismiss.textContent = "Clear";
      dismiss.setAttribute("aria-label", "Clear notification");
      dismiss.addEventListener("pointerdown", event => {
        // A hint must not take focus or turn a held driving key into a click.
        event.preventDefault(); event.stopPropagation();
      });
      dismiss.addEventListener("pointerup", event => event.stopPropagation());
      dismiss.addEventListener("click", event => {
        event.preventDefault(); event.stopPropagation(); clear();
      });
      dismiss.addEventListener("keydown", event => {
        if (event.defaultPrevented) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault(); event.stopPropagation();
        if (!event.repeat) clear();
      });
      dismiss.addEventListener("focus", event => {
        const previous = event.relatedTarget as HTMLElement | null;
        if (previous?.isConnected && typeof previous.focus === "function" && !line?.contains(previous)) returnFocus = previous;
      });
      line.append(copy, dismiss);
    }
    copy!.setAttribute("role", role);
    if (line.parentElement !== host) host.append(line);
    visibleNotices.set(line, clear);
    if (label) {
      const heading = document.createElement("small");
      heading.textContent = label;
      copy!.replaceChildren(heading, " " + message);
    } else {
      copy!.textContent = message;
    }
    while (host.childElementCount > MAX_VISIBLE) {
      const first = host.firstElementChild as HTMLElement;
      const remove = visibleNotices.get(first);
      if (remove) remove(); else first.remove();
    }
    expiry?.cancel();
    if (line.animate) {
      const reduced = document.documentElement.dataset.reduceMotion === "true" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      expiry = line.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: EXIT_FADE_MS, delay: SCREEN_NOTICE_MS - EXIT_FADE_MS,
        easing: reduced ? "steps(1, end)" : "ease-in", fill: "forwards",
      });
      // Anchor expiry to publication, even if asset loading delays the first animation frame.
      expiry.startTime = performance.now();
    }
    timeout = setTimeout(clear, SCREEN_NOTICE_MS);
  }
  return { show, clear };
}

/** A dismissed editor cannot publish a late asynchronous result into another screen. */
export function useScreenNotice() {
  const [source] = useState(() => {
    const notice = createScreenNotice();
    let active = false;
    return {
      publish: (message: string, role?: NoticeRole, label?: string) => { if (active) notice.show(message, role, label); },
      mount: () => {
        active = true;
        return () => { active = false; notice.clear(); };
      },
    };
  });
  useLayoutEffect(() => source.mount(), [source]);
  return source.publish;
}

export function ScreenNotice({ message, eventId, role, label }: { message?: string | null; eventId?: string | number; role?: NoticeRole; label?: string }) {
  const show = useScreenNotice();
  useEffect(() => { show(message ?? "", role, label); }, [show, message, eventId, role, label]);
  return null;
}
