import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, DoubleSide, type Group, type MeshBasicMaterial } from "three";
import { usePersonalGarage } from "../../store/social/personalGarage";
import { fleetProjector } from "./garageMenuLandmarks";
import { useGarageDeviceSession } from "./garageDeviceSession";
import { garageFixture } from "./garageFixtureModels";

// A small wireframe drawing above the trolley. One set of segments, with
// no separate car assets or offscreen render while the room is at rest.
function fleetOutline() {
  const lines: number[] = [];
  const profile = [
    [-.398,.069,.104], [-.38,.141,.145], [-.26,.158,.149], [-.147,.23,.118],
    [-.085,.242,.115], [.066,.241,.115], [.188,.164,.14], [.348,.143,.139],
    [.404,.109,.116], [.4,.056,.111], [.326,.044,.14], [.29,.122,.145],
    [.2,.122,.145], [.156,.044,.14], [-.161,.044,.14], [-.198,.122,.145],
    [-.288,.122,.145], [-.33,.045,.14], [-.398,.069,.104],
  ];
  for (const side of [-1, 1]) {
    for (let i=1;i<profile.length;i++) {
      const [x,y,z] = profile[i], [px,py,pz] = profile[i-1];
      lines.push(px,py,pz*side,x,y,z*side);
      if (side > 0 && (i<10 || i===14)) lines.push(x,y,z,x,y,-z);
    }
    lines.push(-.37,.144,.144*side,.349,.144,.144*side,
      -.053,.145,.141*side,-.053,.24,.117*side);
    for (const x of [-.244,.245]) for (const radius of [.068,.043,.018]) {
      for (let i=0;i<32;i++) {
        for (const n of [i,i+1]) lines.push(x + Math.cos(n*Math.PI/16)*radius,
          .069+Math.sin(n*Math.PI/16)*radius,.147*side);
      }
    }
  }
  return new Float32Array(lines);
}

export function GarageFleetHologram() {
  const layout = usePersonalGarage(s=>s.layout);
  const [x,,z] = fleetProjector(layout);
  const y = (garageFixture("toolbox")?.model.size[1] ?? .99) + .018;
  const lines = useMemo(() => fleetOutline(), []);
  const car = useRef<Group>(null);
  const active = useGarageDeviceSession(s => Boolean(s.active?.presented));
  const activity = useGarageDeviceSession(s => s.active?.activity);
  const beam = useRef<MeshBasicMaterial>(null);
  const pulse = useRef(0);
  const invalidate = useThree(s => s.invalidate);
  useLayoutEffect(() => {
    const motion = document.documentElement.dataset.reduceMotion !== "true";
    pulse.current = active && motion ? .38 : 0;
    if (beam.current) beam.current.opacity = active ? .18 : .12;
    invalidate();
  }, [active, activity, invalidate]);
  useFrame(({clock}, delta)=>{
    const motion = document.documentElement.dataset.reduceMotion !== "true";
    if (beam.current && pulse.current > 0) {
      pulse.current = motion ? Math.max(0, pulse.current - Math.min(delta, .075)) : 0;
      beam.current.opacity = .18 + .12 * pulse.current / .38;
      if (pulse.current > 0) invalidate();
    }
    if (car.current && motion) {
      car.current.rotation.y = .34 * Math.sin(clock.elapsedTime * .65);
    }
  });
  return <group name="garage-fleet-hologram" position={[x,y,z]} rotation-y={layout.toolbox.yaw}>
    <mesh rotation-x={-Math.PI/2} scale={[1,.52,1]}>
      <ringGeometry args={[.38,.40,64]}/>
      <meshBasicMaterial color="#7af9ff" toneMapped={false} side={DoubleSide}/>
    </mesh>
    <mesh position-y={.14} scale={[1,1,.52]}>
      <cylinderGeometry args={[.415,.21,.27,48,1,true]}/>
      <meshBasicMaterial ref={beam} color="#28d7ff" transparent opacity={.12} blending={AdditiveBlending}
        depthWrite={false} side={DoubleSide} toneMapped={false}/>
    </mesh>
    <group ref={car} position-y={.255}>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[lines,3]}/>
        </bufferGeometry>
        <lineBasicMaterial color="#80faff" toneMapped={false} transparent depthWrite={false}/>
      </lineSegments>
    </group>
  </group>;
}
