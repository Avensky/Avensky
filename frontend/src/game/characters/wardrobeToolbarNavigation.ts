import { createToolbarNavigation } from "../social/toolbarNavigation";
const GROUP_SELECTOR = "[data-wardrobe-focus-group]";
const groupOrder = ["angles", "rotation", "zoom", "content"];

export function wardrobeFocusGroup(element: Element | null) {
  return element?.closest<HTMLElement>(GROUP_SELECTOR)?.dataset.wardrobeFocusGroup;
}

/** The tool order stays stable as the page reflows and inspectors open or close. */
export function createWardrobeToolbarNavigation() {
  return createToolbarNavigation(groupOrder, "data-wardrobe-focus-group", "data-wardrobe-navigation-focus");
}
