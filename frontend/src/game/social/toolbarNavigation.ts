import { FORM_CONTROL_SELECTOR, usableFormControl } from "./formRows";

/** Both station editors use the same remembered focus and skip unavailable controls. */
export function createToolbarNavigation(groupOrder: readonly string[], attribute: string, indicator: string) {
  const groupOf = (element: Element | null) => element?.closest('[' + attribute + ']')?.getAttribute(attribute);
  const lastControl = new Map<string, HTMLElement>();
  let currentGroup: string | undefined;
  let indicated: HTMLElement | undefined;

  function indicate(control?: HTMLElement) {
    if (indicated === control) return;
    indicated?.removeAttribute(indicator);
    indicated = control;
    indicated?.setAttribute(indicator, "");
  }

  function focusControl(control: HTMLElement) {
    // A touch can select a different toolbar while native focus stays on this very control.
    remember(control);
    indicate(control);
    if (control === document.activeElement) control.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    else control.focus({ preventScroll: true });
  }

  function remember(target: EventTarget | null, pointer = false) {
    if (!(target instanceof window.Element)) return;
    if (pointer) indicate();
    const group = groupOf(target);
    if (!group) {
      indicate();
      if (target.closest(".menu-frame-header, [role=tablist][data-controller-tab-only]")) currentGroup = undefined;
      return;
    }
    const control = target.closest<HTMLElement>(FORM_CONTROL_SELECTOR);
    if (control && usableFormControl(control)) {
      currentGroup = group;
      lastControl.set(group, control);
      if (indicated) indicate(control);
    }
  }

  function cycle(root: HTMLElement, direction: number) {
    const index = groupOrder.indexOf(currentGroup ?? "");
    const start = index < 0 && direction < 0 ? 0 : index;
    for (let step = 1; step <= groupOrder.length; step++) {
      const group = groupOrder[(start + step * direction + groupOrder.length) % groupOrder.length];
      const previous = lastControl.get(group);
      if (previous && (group !== "catalog" || previous.matches("[aria-pressed=true]")) && root.contains(previous) && groupOf(previous) === group && usableFormControl(previous)) {
        focusControl(previous);
        return;
      }
      const panes = root.querySelectorAll<HTMLElement>(`[${attribute}="${group}"]`);
      for (const pane of panes) {
        if (pane.closest("[hidden],[inert]")) continue;
        // Prefer the active shot without applying it again or activating a content action.
        const selected = pane.querySelector<HTMLElement>(group === "catalog" ? '[data-grid-item][aria-pressed=true]' :
          group === "zoom" ? '.preview-zoom-slider' : group === "angles" ? '[aria-pressed=true]' : '[data-toolbar-default]');
        const target = selected && usableFormControl(selected) ? selected
          : Array.from(pane.querySelectorAll<HTMLElement>(FORM_CONTROL_SELECTOR)).find(item=>groupOf(item)===group && usableFormControl(item));
        if (target) {
          focusControl(target);
          return;
        }
      }
    }
  }

  return { remember, cycle };
}
