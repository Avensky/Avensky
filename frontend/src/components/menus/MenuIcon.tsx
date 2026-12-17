const play = "m7 4 14 8-14 8Z";
const monitor = "M3 4h18v12H3zM8 20h8m-4-4v4";
const car = "M3 14h18l-2-5a2 2 0 0 0-2-1H7a2 2 0 0 0-2 1zm1 0v5m16-5v5M7 17h10M7 12h.01m10 0h.01";
const globe = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c-5 4-5 14 0 18 5-4 5-14 0-18ZM3 12h18";

const paths = {
  add: "M12 4v16M4 12h16",
  heart: "M12 21 3.8 13a5.6 5.6 0 0 1 8.2-7.6 5.6 5.6 0 0 1 8.2 7.6Z",
  back: "m11 5-7 7 7 7m-7-7h16",
  chevron: "m9 5 7 7-7 7",
  edit: "m4 16-1 5 5-1L20 8l-4-4ZM13 7l4 4",
  play,
  resume: play,
  open_world: globe,
  explore: "m3 18 6-10 4 6 2-3 6 7ZM15 6h6m-3-3v6",
  heroes: "m12 3 8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6zm0 5 1 2 2 1-2 1-1 2-1-2-2-1 2-1Z",
  career: "M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H3v2a4 4 0 0 0 5 4m9-6h4v2a4 4 0 0 1-5 4m-4 2v5m-4 1h8",
  phone: "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm3 3h4m-3 14h2",
  email: "M3 5h18v14H3zm0 1 9 7 9-7",
  lock: "M6 11h12v10H6zm2 0V7a4 4 0 0 1 8 0v4",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2Z",
  social: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm6 8v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M16 5a3 3 0 0 1 0 6m5 8v-2a4 4 0 0 0-3-4",
  settings: "M10 3h4l.5 2.4 1.4.8 2.3-.8 2 3.3-1.8 1.6v2.9l1.8 1.6-2 3.4-2.3-.8-1.4.8L14 21h-4l-.5-2.8-1.4-.8-2.3.8-2-3.4 1.8-1.6v-2.9L3.8 8.7l2-3.3 2.3.8 1.4-.8L10 3Zm5.2 9a3.2 3.2 0 1 0-6.4 0 3.2 3.2 0 0 0 6.4 0Z",
  debug_menu: "M8 6 6 3m10 3 2-3M7 9H4m16 0h-3M7 14H4m16 0h-3m-5-7a5 5 0 0 1 5 5v3a5 5 0 0 1-10 0v-3a5 5 0 0 1 5-5Zm0 1v12",
  wardrobe: "M10 6a2 2 0 1 1 3.1 1.7C12.4 8.2 12 8.7 12 10l8.1 5.3A1.5 1.5 0 0 1 19.3 18H4.7a1.5 1.5 0 0 1-.8-2.7L12 10",
  parking: "M3 3h18v18H3zM9 17V7h4a3 3 0 0 1 0 6H9",
  vehicle_select: car,
  vehicles: car,
  map: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16",
  taxi: "M3 14h18l-2-5a2 2 0 0 0-2-1H7a2 2 0 0 0-2 1zm1 0v5m16-5v5M7 17h10M7 12h.01m10 0h.01M9 8V5h6v3",
  headset: "M4 15v-3a8 8 0 0 1 16 0v5c0 2-2 4-5 4h-2M4 12h3v6H4zm13 0h3v6h-3z",
  cockpit: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM3 11h7m4 0h7m-9 3v7",
  missions: "M3 21h18M5 20V4h13l-3 4 3 4H5",
  leave_game: "M10 4H4v16h6m4-12 4 4-4 4m-6-4h10",
  display: monitor,
  rendering: monitor,
  hud: "M4 8V5h4m8 0h4v3m0 8v3h-4m-8 0H4v-3m3-4h10m-5-5v10",
  drivetrain: "M5 5v14m7-14v14m7-14v14M5 12h14",
  audio: "M3 10v4h4l5 4V6l-5 4zm12-1a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12",
  keyboard: "M3 6h18v12H3zm3 4h.01m3 0h.01m3 0h.01m3 0h.01m3 0h.01m-11 4h10",
  controller: "M8 8h8a4 4 0 0 1 4 3l1 5a2 2 0 0 1-3 2l-3-3H9l-3 3a2 2 0 0 1-3-2l1-5a4 4 0 0 1 4-3Zm-2 4h4m-2-2v4m8-2h.01m2 2h.01",
  other: "M5 12h.01m7 0h.01m7 0h.01",
  accessibility: "M12 5h.01M5 8l7 2 7-2m-7 2v5m0 0-4 6m4-6 4 6",
  appearance: "M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4 1 1 0 0 1 1-2h2a4 4 0 0 0 4-4c0-4-4-8-9-8ZM7 11h.01m3-4h.01m5 0h.01m3 4h.01",
  garage: "m3 9 9-5 9 5v11H3zm4 11v-8h10v8",
  visualizers: "M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4m0-4h16",
  environment: globe,
  tank: "m12 3 8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6zM8 11h8m-4-3v6",
  dps: "M6 19 18 5m-3 0h3v3M5 12l5-5m4 10 5-5",
  support: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5z",
  sea: "M3 15l3 4h12l3-4-9-3zm9-3V4m0 1h5l-1 3h-4M2 22q2-2 5 0 2 1 5-1 2 2 5 0 3 2 5 0",
  trucks: "M2 6h12v11H2zM14 10h4l4 4v3h-8M4 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm12 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z",
  helicopter: "M3 5h16M11 5v4M3 10l4 4h11c3 0 4-2 1-4l-3-1H8l-5-2zm5 8h12M10 14v4m6-4v4",
  drone: "m6 6 12 12m0-12L6 18M4 3a3 3 0 1 0 3 3 3 3 0 0 0-3-3zm16 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm16 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  air: "M12 3c-1 0-2 2-2 4v4l-7 5v2l7-2v3l-2 2 4-1 4 1-2-2v-3l7 2v-2l-7-5V7c0-2-1-4-2-4z",
  concepts: "m12 3 8 5v8l-8 5-8-5V8zm0 5v4m-4-2 4 2 4-2m-4 2v5",
  captures: "M3 12h4l3-6 4 12 3-6h4",
};

export type MenuIconName = keyof typeof paths;

export function MenuIcon({ name }: { name: MenuIconName }) {
  return (
    <svg className="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}
