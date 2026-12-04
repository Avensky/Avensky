import type { V3 } from "../document/layoutDocument";
import { scenicPath, type ScenicShape } from "../generation/scenicRoad";

// Match the district plan with +Z down. Preview uses the same chords
// for the hillside cut, pavement and lane graph.
export function ScenicSketch({shape, length, bend, yaw, grade}: {
  shape: ScenicShape; length: number; bend: number; yaw: number; grade: number;
}) {
  let points: V3[];
  try {
    points = scenicPath(shape, length, bend, [0,0,0], yaw, grade);
  } catch {
    return null; // Allow edits in progress. Preview reports validation errors.
  }
  const xs = points.map(p => p[0]), zs = points.map(p => p[2]);
  const left = Math.min(...xs), top = Math.min(...zs);
  const width = Math.max(...xs)-left, height = Math.max(...zs)-top, unit = Math.max(width, height)/100;
  const [x, rise, z] = points.at(-1)!;
  return <div className="ww-road-plan">
    <svg role="img" aria-label="Scenic route from the white start to the gold exit"
      viewBox={[left-7*unit, top-7*unit, width+14*unit, height+14*unit].join(" ")}>
      <polyline points={points.map(([u,,v])=>u+","+v).join(" ")} fill="none"
        stroke="#67d8cf" strokeWidth={3*unit} strokeLinejoin="round"/>
      <circle cx="0" cy="0" r={4*unit} fill="#edf2e8"/>
      <circle cx={x} cy={z} r={4*unit} fill="#fdbe57"/>
    </svg>
    <small>{length} m · {rise > 0 ? "+" : ""}{rise.toFixed(1)} m elevation · Level ends</small>
  </div>;
}
