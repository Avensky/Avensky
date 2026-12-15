import { memo } from "react";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useMarkedEscape } from "../../store/missions/stormStore";
import { useMotionView } from "../../store/session/networkViews";
import { useWorldStore } from "../../store/world/worldStore";
import { tornadoMapFraction, tornadoMapTrack, tornadoSite, tornadoWindRadius } from "../../world/tornadoTrack";

export const TornadoMap = memo(function TornadoMap({ range }: { range: number }) {
  const track = useWorldStore(s => tornadoMapTrack(tornadoSite(s.map)));
  const room = useWorldStore(s => s.map?.combat_world_id);
  const escape = useMarkedEscape();
  const u = useMotionView(s => track && s.connected && s.room_id === room && s.snapshot && !s.snapshot.match_state
    ? tornadoMapFraction(track, vehiclePresentationSeconds(s.snapshot)) : null);
  if (!track || u === null) return null;
  const [x, z] = track.from;
  const dx = track.to[0] - x, dz = track.to[1] - z;
  const length = Math.hypot(dx, dz);
  if (!(length > 0)) return null;
  const angle = Math.atan2(dz, dx) * 180 / Math.PI;
  const size = Math.min(length / 3, Math.max(5, range / 58));
  return <g pointerEvents="none" role="img" aria-label="Tornado path and direction">
    <title>Tornado path · Avoid the marked strip</title>
    <g transform={`translate(${x} ${z}) rotate(${angle})`}>
      <line x2={length} stroke="#ff8629" strokeOpacity={0.48} strokeWidth={2 * tornadoWindRadius} strokeLinecap="round" />
      <line x2={length} stroke="#fff3c8" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      <path transform={`translate(${length} 0) scale(${size})`} d="M0 0L-1 -.7 -.75 0 -1 .7Z"
        fill="#ffe39e" stroke="#382013" strokeWidth={0.12} strokeLinejoin="round" />
      <circle cx={length * u} r={size * 0.53} fill="#351a0e" stroke="#ffcf75" strokeWidth={size * 0.2} />
    </g>
    {escape?.gates.map(([gx, , gz], i) => <path key={gx}
      transform={`translate(${gx} ${gz}) scale(${i ? size : -size} ${size})`}
      d="M-.75 -.8 .25 0 -.75 .8 -.08 .8 .92 0 -.08 -.8Z"
      fill="#80ffda" stroke="#153936" strokeWidth={.17} />)}
  </g>;
});
