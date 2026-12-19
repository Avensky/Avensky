import { useMarkedEscape, useMarkedRefuge } from "../store/missions/stormStore";

// Static beacons keep their shape in rain and with reduced motion enabled.
// The road turn is guidance only. Both scoring circles sit on the lot deck.
export function StormRefugeMarkers() {
  const refuge = useMarkedRefuge();
  const escape = useMarkedEscape();
  if (escape) {
    const [west, east] = escape.gates;
    const yaw = Math.atan2(west[2] - east[2], east[0] - west[0]);
    return <group name="University Avenue exits">
      {escape.gates.map(([x, y, z], i) => <group key={x} position={[x, y + .08, z]} rotation-y={yaw + (i ? 0 : Math.PI)}>
        {[-1, 1].map(side => <group key={side}>
          <mesh position={[0, 1.1, side * 4.6]}>
            <boxGeometry args={[.22, 2.2, .22]} />
            <meshBasicMaterial color="#82ffdb" toneMapped={false} />
          </mesh>
          {[-2.1, 0, 2.1].map(u => <mesh key={u} position={[u, 0, side * 1.65]} rotation-y={side * 1.16}>
            <boxGeometry args={[3.65, .035, .35]} />
            <meshBasicMaterial color="#82ffdb" toneMapped={false} />
          </mesh>)}
        </group>)}
      </group>)}
    </group>;
  }
  if (!refuge) return null;
  const { radius, bays, turn } = refuge;
  return <group name="MTS storm refuge">
    {bays.map(([x, y, z]) => <group key={x} position={[x, y + 0.055, z]}>
      <mesh rotation-x={-Math.PI / 2}>
        <ringGeometry args={[radius - 0.34, radius + 0.08, 64]} />
        <meshBasicMaterial color="#103c39" toneMapped={false} />
      </mesh>
      <mesh position-y={0.01} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[radius - 0.23, radius, 64]} />
        <meshBasicMaterial color="#7dffcf" toneMapped={false} />
      </mesh>
      <mesh position-y={0.38}>
        <cylinderGeometry args={[radius, radius, 0.76, 64, 1, true]} />
        <meshBasicMaterial color="#62ffd1" transparent opacity={0.18} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>)}
    <group position={turn} rotation-y={-39.247744 * Math.PI / 180}>
      {[5.6, 7.5, 9.4].map(z => <group key={z} position={[0, 0.10, z]}>
        {[-1, 1].map(sign => <mesh key={sign} position-x={sign * 0.76} rotation-y={sign * 0.55}>
          <boxGeometry args={[1.98, 0.025, 0.34]} />
          <meshBasicMaterial color="#ffcd67" toneMapped={false} />
        </mesh>)}
      </group>)}
    </group>
  </group>;
}
