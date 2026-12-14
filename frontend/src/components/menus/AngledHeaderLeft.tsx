import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Back stays outside the scrolling strip. Only this group wraps below right-hand actions. */
export function AngledHeaderLeft({ leading, children }: { leading: ReactNode; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = strip.current;
    if (!viewport) return;
    const revealSelection = () => {
      if (viewport.scrollWidth <= viewport.clientWidth) return;
      const selected = viewport.querySelector('[role="tab"][aria-selected="true"]');
      if (!selected) return;
      const bounds = viewport.getBoundingClientRect();
      const tab = selected.getBoundingClientRect();
      const left = viewport.previousElementSibling?.getBoundingClientRect().right ?? bounds.left;
      if (tab.left < left) viewport.scrollLeft += tab.left - left;
      else if (tab.right > bounds.right) viewport.scrollLeft += tab.right - bounds.right;
    };
    revealSelection();
    const selection = new window.MutationObserver(revealSelection);
    selection.observe(viewport, { subtree: true, childList: true, attributeFilter: ["aria-selected"] });
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(revealSelection);
    size?.observe(viewport);
    if (viewport.firstElementChild) size?.observe(viewport.firstElementChild);
    return () => { selection.disconnect(); size?.disconnect(); };
  }, []);
  return <div className="angled-header-left">
    {leading}
    <div ref={strip} className="tabbed-angled-scroll">{children}</div>
  </div>;
}
