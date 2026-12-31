import { useConnectionView } from "../store/session/networkViews";
import { useCareerTrial } from "../game/hub/careerJobsModel";

export function CareerCourseMarkers() {
  const room = useConnectionView(s => s.room_id);
  const trial = useCareerTrial(s => s.trial?.world_id === room ? s.trial : null);
  if (!trial?.target) return null;
  const [x, y, z] = trial.target;
  return <>
    {trial.gates.slice(1).map(([bx, by, bz], i) => {
      const [ax, ay, az] = trial.gates[i];
      const length = Math.hypot(bx - ax, bz - az);
      return <mesh key={i} position={[(ax + bx) / 2, (ay + by) / 2 + .045, (az + bz) / 2]}
        rotation={[-Math.PI / 2, 0, Math.atan2(az - bz, bx - ax)]}>
        <planeGeometry args={[length, .26]} />
        <meshBasicMaterial color="#94b8ae" />
      </mesh>;
    })}
    <mesh position={[x, y + .055, z]} rotation-x={-Math.PI / 2}>
      <ringGeometry args={[5.7, 6.45, 40]} />
      <meshBasicMaterial color="#8bf2ca" />
    </mesh>
    <mesh position={[x, y + 3.1, z]} rotation-z={Math.PI}>
      <coneGeometry args={[.62, 1.2, 4]} />
      <meshBasicMaterial color="#8bf2ca" />
    </mesh>
  </>;
}
