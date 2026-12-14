/** Shared menu metadata stays available without loading the character editors. */
export const WARDROBE_TABS = [
  { id: "appearance", label: "Apparel" }, { id: "body", label: "Body" },
  { id: "emotes", label: "Emotes" }, { id: "poses", label: "Poses" },
  { id: "accessories", label: "Accessories" }, { id: "settings", label: "Settings" },
] as const;
export const GROWTH_TABS = [
  { id: "attributes", label: "Stats" }, { id: "traits", label: "Traits" },
  { id: "specialties", label: "Interests" }, { id: "style", label: "Style" },
  { id: "talents", label: "Talents" }, { id: "voice", label: "Voice" },
  { id: "body", label: "Body" },
] as const;
export const CHARACTER_TABS = [...GROWTH_TABS, ...WARDROBE_TABS.filter(tab => tab.id !== "body")] as const;
export type CharacterTab = typeof CHARACTER_TABS[number]["id"];
