import type { MapSnapshot } from "../store/world/worldStore";
import { useSummitTrial } from "../ui/Minimap/summitTrialSession";

/** Personal race furniture has no world colliders and is visible only to the entrant. */
export function SummitTrialGates({map}:{map:MapSnapshot}) {
  const course=useSummitTrial(s=>s.active?.world===map?s.active.course:null);
  if(!course)return null;
  return <group>{course.gates.map((g,i)=>{
    const index=course.stations.indexOf(g.station), width=course.frames[index].width;
    const p=g.point, finish=i===course.gates.length-1;
    const color=i===0?"#60deab":finish?"#f6f2dc":"#f3b84a";
    return <group key={i} position={[p.x,p.y,p.z]} rotation-y={g.yaw}>
      {[-1,1].map(side=><group key={side} position-x={side*(width/2+.4)}>
        <mesh position-y={1.4}><cylinderGeometry args={[.065,.065,2.8,8]}/><meshStandardMaterial color="#555e62"/></mesh>
        <mesh position={[side*.36,2.4,0]}><boxGeometry args={[.72,.64,.05]}/><meshBasicMaterial color={color}/></mesh>
      </group>)}
      {(i===0 || finish) && Array.from({length:12},(_,k)=><mesh key={k} position={[(k-5.5)*width/12,.065,0]}>
        <boxGeometry args={[width/12,.02,.26]}/><meshBasicMaterial color={k%2?"#273331":color}/>
      </mesh>)}
    </group>;
  })}</group>;
}
