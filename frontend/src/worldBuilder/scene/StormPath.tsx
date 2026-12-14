import type { LayoutObject } from "../document/layoutDocument";
import { stripTrack } from "../document/tornadoRoute";

/** World-plan units are metres. The shaded capsule includes the wind falloff. */
export function StormPath({ strip, reverse, blocked = false }: {
  strip: LayoutObject; reverse: boolean; blocked?: boolean;
}) {
  const { from, to, length } = stripTrack(strip, reverse);
  if (!length) return null;
  const yaw = Math.atan2(to[1] - from[1], to[0] - from[0]) * 180 / Math.PI;
  const color = blocked ? "#ff806a" : "#67f9db";
  return <g transform={`translate(${from[0]} ${from[1]}) rotate(${yaw})`} pointerEvents="none">
    <rect x="-10" y="-10" width={length + 20} height="20" rx="10" fill={color} fillOpacity=".23"
      stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
    <path d={`M0 0H${length}m-7 -5 7 5-7 5`} stroke="#0c1c29" strokeWidth="4" fill="none"/>
    <path d={`M0 0H${length}m-7 -5 7 5-7 5`} stroke="#fff" strokeWidth="1.8" fill="none"/>
    <circle r="3" fill="#fff" stroke="#0c1c29"/>
  </g>;
}
