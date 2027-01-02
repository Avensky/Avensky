import type { BrzCabinColors } from "../preview/brzCabin";

type Part = keyof BrzCabinColors;
export const cabinLabels: Record<Part,string> = {
  "seat-fabric":"Fabric", "seat-shell":"Shells", "seat-rail":"Rails", "seat-brace":"Braces",
  "seat-belt":"Straps", "seat-buckle":"Buckles", "harness-mount":"Mounts",
  "steering-wheel":"Rim", "steering-trim":"Trim", "parking-brake":"Brake", "shift-knob":"Shifter",
};

// A colored insert identifies the exact surface affected, even on a factory car.
function PartFace({part, paint}: {part:Part; paint:string}) {
  switch (part) {
    case "seat-fabric":
    case "seat-shell":
      return <>
        <path fill={part==="seat-shell"?paint:"#364352"} d="M23 5h23l9 10-2 13 5 13 18-3 10 10-6 10H29l-8-15-6-26z"/>
        <path fill={part==="seat-fabric"?paint:"#253142"} d="M25 8h18l5 9-5 15 6 11 22-1 6 8-41 3-9-13-6-22z"/>
        <path fill="#101723" d="M24 16h7v5h-7zm13 0h8v5h-8z"/>
        <path d="m32 27 7 19 24 1M53 18l-4 12 5 10" fill="none" stroke="#fff8" strokeDasharray="2 3"/>
      </>;
    case "seat-rail":
      return <g fill={paint}>
        {[0,22].map(y=><g key={y} transform={`translate(0 ${y})`}>
          <path d="m11 22 58-14 18 5v7L28 34l-17-5z"/>
          <path d="m11 22 17 5 59-14-18-5z" fill="#ffffff35"/>
          <path d="m25 21 44-10" stroke="#101723" strokeWidth="3"/>
          <path d="m35 29 42-10" stroke="#ffffffb0" strokeDasharray="2 5"/>
        </g>)}
      </g>;
    case "seat-brace":
      return <g fill={paint}>
        <path d="M12 16h10l11 19h35l10-19h10l-8 35H20z"/>
        <path d="M16 45h68l6 10H10z"/>
        <path d="M19 22l8 17h46l8-17" fill="none" stroke="#fff8"/>
        <path d="M18 50h8m48 0h8" stroke="#101723" strokeWidth="4"/>
      </g>;
    case "seat-belt":
      return <>
        <path d="M21 6h18l8 31h6l8-31h18L63 43l18 4-5 12-26-9-26 9-5-12 18-4z" fill={paint}/>
        <path d="m30 9 13 35m27-35L57 44" stroke="#fff9" strokeDasharray="2 3"/>
        <path d="m26 24 15-5m18 0 15 5" strokeWidth="5"/>
        <circle cx="50" cy="44" r="10" fill="#263040"/><circle cx="50" cy="44" r="5" fill="#c2cbd4"/>
      </>;
    case "seat-buckle":
      return <>
        <path fill="#394858" d="M6 23h21v20H6zm68 0h20v20H74z"/>
        <path d="M23 19h26v27H23zm40 2h15v23H63v-7h-8v-9h8z" fill={paint}/>
        <rect x="28" y="24" width="16" height="16" rx="3" fill="#ed483b" stroke="#662a31"/>
        <path d="M32 31h8m25-3v9" stroke="#fff" strokeWidth="3"/>
      </>;
    case "harness-mount":
      return <g fill={paint}>
        {[18,56].map(x=><g key={x} transform={`translate(${x} 5)`}>
          <path d="M0 41V14a13 13 0 0 1 26 0v27z"/>
          <path d="M0 34h26l5 17H-5z" fill={paint}/>
          <circle cx="13" cy="14" r="6" fill="#111923"/><path d="M6 42h14" strokeWidth="5"/>
        </g>)}
      </g>;
    case "steering-wheel":
    case "steering-trim":
      return <>
        <circle cx="50" cy="32" r="26" stroke={part==="steering-wheel"?paint:"#586578"} strokeWidth="10" fill="none"/>
        <path d="M26 24l17 3h14l17-3v9l-15 6-5 17h-8l-5-17-15-6z" fill={part==="steering-trim"?paint:"#455264"}/>
        <circle cx="50" cy="33" r="10" fill="#1a2431"/>
        <path d="M32 16Q49-3 68 16M46 33h8" stroke="#fff9" fill="none"/>
      </>;
    case "parking-brake":
      return <>
        <path d="M8 12l9-3 53 29 15 2 6 13H55l-6-14L9 19z" fill="#495567"/>
        <path d="m13 21 7-15 42 22-9 14z" fill={paint}/>
        <path d="m21 17 33 18" stroke="#fff9" strokeDasharray="2 3"/>
        <circle cx="66" cy="45" r="4" fill="#111923"/>
      </>;
    case "shift-knob":
      return <>
        <path d="M15 56l18-14 9-20h16l9 20 18 14z" fill="#38475b"/>
        <path d="m24 54 20-20m15 20L54 34" stroke="#a9afba"/>
        <rect x="31" y="4" width="38" height="32" rx="14" fill={paint}/>
        <path d="M41 12v13m9-13v13m9-13v13M41 18h18" stroke="#101723" strokeWidth="4"/>
        <path d="M41 12v13m9-13v13m9-13v13M41 18h18" stroke="#ffffff"/>
      </>;
  }
}

export function BrzCabinProfile({part, color}: {part:Part; color?:string}) {
  return <svg aria-hidden="true" viewBox="0 0 100 64" stroke="#bac9dc" strokeWidth="1.6" strokeLinejoin="round">
    <PartFace part={part} paint={color ?? "var(--app-accent,#79ddff)"}/>
  </svg>;
}
