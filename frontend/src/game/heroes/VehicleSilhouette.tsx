import type { VehicleEntry } from "../alpha/vehicleDirectory";
import { FleetProfile } from "./FleetProfile";
import { classNameFor } from "./workshopGroups";

const outlines: Record<string, string> = {
 'Sports coupes':'M13 29 3 28l1-7 8-3 18-2 15-7q7-3 22 0l18 7h12l-1 5 2 5-9 3M31 29h40M35 16l13-6 8-.8-1 7zM59 9l9 2 10 5H58zM5 22h7l3-3M56 19h4M31 26l38-2M90 19h6',
 'Muscle cars':'M13 29 3 28 2 19l7-2 26-2 11-7h18l21 8 13-1v11l-9 2M31 29h40M39 15l9-5h8v6zM59 10h4l15 6H59ZM5 22l9-2M30 21l67-3M31 26h38M90 22h7',
 'Compacts':'M13 29H6l-1-6 3-7 18-3 12-8h30l9 8 11 3-1 12M31 29h40M32 13l9-6h8v6zM53 7h14l5 6H53ZM7 21l6-3M29 17h42M49 17v9M31 26h39M80 16v3',
 'SUVs & crossovers':'M13 29H5L4 18l6-5 21-2 10-7h43l10 10 3 3v11H89M31 29h40M32 26h38M34 13l9-7h8v7zM54 6h13v7H54zM70 6h12l7 7H70zM53 16v9M7 17h9l-3 3H6M94 17h-6v3h7M46 2h33',
 'Pickups':'M13 29H3v-8l2-1v-6l19-2L37 4h25v10h36v13l-9 2M31 29h40M29 13l10-7h6v7zM48 6h10v7H48zM46 16v11M62 16v10M6 16h9v4H6M31 26h38M94 15v6h4',
 'Patrol':'M13 29H4V18l4-1 20-2 13-8h25l14 8h16l2 10-9 4M31 29h40M34 15l10-6h8v6zM55 9h10l10 6H55zM3 14v14M47 6V3h10v3M32 18h40M53 18v9M31 26h39M4 21h10',
 'Specialty':'M13 29H3l5-7 21-4L49 9l15-1 17 5 16 1 1 6-9 9M31 29h40M36 18l15-7 10-1-6 7zM65 10l10 4-15 3zM6 25l9-5M35 28l22-5 10-4H46M86 16h10'
};

export function VehicleSilhouette({ example }: { example?: VehicleEntry }) {
  const type = example && classNameFor(example);
  if (example?.craft && type && !outlines[type]) return <FleetProfile craft={example.craft}/>;
  const car = <g>
    <path d={outlines[type ?? "Sports coupes"] ?? outlines["Sports coupes"]}/>
    <circle cx="22" cy="27" r="6.8"/><circle cx="80" cy="27" r="6.8"/>
    <circle cx="22" cy="27" r="3.4" opacity=".55"/><circle cx="80" cy="27" r="3.4" opacity=".55"/>
  </g>;
  return <svg viewBox="0 0 102 36" fill="none" stroke="currentColor" strokeWidth="1.25"
    strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    {!example ? <>
      <g transform="translate(23 0) scale(.73)" opacity=".45">{car}</g>
      <g transform="translate(12 5) scale(.73)" opacity=".7">{car}</g>
      <g transform="translate(2 11) scale(.73)">{car}</g>
    </> : type === "Naval" ? <path d="M4 20h95L88 31H29L13 27zM27 20v-7h47l11 7M50 12V7h13l6 5M46 7h17M51 7V2M15 34h75"/>
      : type === "Tracked" ? <path d="M11 20H92L80 32H25ZM19 19l12-9h42l4 9M40 9V5h22l5 5M4 6h36M23 25h55"/>
      : car}
  </svg>;
}
