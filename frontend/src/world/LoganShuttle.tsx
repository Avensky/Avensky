import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { TrolleySection } from "../worldBuilder/scene/TrolleySection";
import { Boxes, TrolleyShell, type Box } from "../worldBuilder/scene/RegionalTransit";
import { useNetworkStore } from "../store/session/networkStore";
import { useUIStore } from "../store/menus/uiStore";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useLoganRide } from "./loganRide";
import { lineLength, railPoint, railYaw, trolleyAt } from "./loganTrolley";
import { LoganPassengers } from "./LoganPassengers";
import type { SurfaceManifest } from "./regionalSurface";

const start = railPoint(0), middle = railPoint(lineLength / 2);
const railY = 13;
const livery = { paint: "#c91c29", wrap: "stripe" } as const;
const concrete = "#a8adb1", steel = "#515c66";

// Grade-separated short turn on the measured Logan corridor. All static
// parts use one instanced draw. The deck clears the terrain by over 6 m.
const track:Box[] = [
  [[0,-.63,250],[4.45,1,550],concrete],[[0,-.14,250],[3.5,.15,550],steel],
  [[0,5.6,250],[.045,.045,550],steel],
];
for(const d of [-1,1]) {
  track.push([[.74*d,-.04,250],[.12,.1,550],"#d0d8da"],[[d*2.18,-.08,250],[.12,.4,550],concrete]);
}
for(let z=-20;z<=520;z+=30) {
  track.push([[0,-8,z],[1.35,13.5,1.6],concrete],[[0,-1.43,z],[3.95,.75,1.9],concrete],
    [[-2.1,2.8,z],[.14,6.3,.14],steel],[[-.91,5.87,z],[2.66,.13,.13],steel]);
}
for(const z of [0,lineLength]) {
  track.push([[3.63,-.22,z],[4.1,1.1,38],concrete],[[1.82,.35,z],[.3,.05,38],"#efb539"],
    [[3.95,3.57,z],[3.8,.19,26],"#145477"],[[3.9,3.45,z],[.33,.08,25],"#ffeda6"],
    [[5.56,1.26,z],[.1,.1,38],steel],[[5.56,.75,z],[.1,.05,38],steel]);
  for(let k=-18;k<=18;k+=3) track.push([[5.56,.79,z+k],[.1,1,.1],steel]);
  for(const k of [-1,1]) {
    track.push([[4,-8,z+12*k],[1.5,15,1.8],concrete],[[4.7,1.9,z+10*k],[.21,3.24,.21],steel],
      [[4.4,.65,z+5*k],[.52,.13,3],steel],[[4.61,.97,z+5*k],[.11,.6,3],steel]);
  }
}

export function LoganShuttle({manifest}:{manifest:SurfaceManifest}) {
  const group = useRef<Group>(null), car = useRef<Group>(null);
  const [near, setNear] = useState(false);
  // Run after the chase camera, before the sector streamer. The server
  // retains the stopped car while the phone owns input.
  useFrame(({camera}) => {
    const net = useNetworkStore.getState(), ride = useLoganRide.getState();
    const me = net.getMe(), snap = net.snapshot;
    const follow = !!ride.view && ride.manifest === manifest && net.playerId === ride.driver && net.connected &&
      useUIStore.getState().overlay === "phone" && me && !me.health?.defeated && Math.abs(me.speed) < .3;
    const p = camera.position;
    group.current!.visible = !!snap && (!!follow || Math.hypot(p.x-middle.x,p.z-middle.z)<900);
    if (!group.current!.visible) {
      if (near) setNear(false);
      return;
    }
    const phase = trolleyAt(snap?.logan_trolley, vehiclePresentationSeconds(snap));
    car.current!.position.z = phase.distance;
    const at = railPoint(phase.distance);
    const detailed = !!follow || Math.hypot(p.x-at.x,p.z-at.z) < (near ? 145 : 120);
    if (near !== detailed) setNear(detailed);
    if (!follow) return;
    const d = phase.outbound ? 1 : -1, cab = ride.view === "cab";
    const eye = railPoint(phase.distance + d * (cab ? 13.65 : -26), cab ? 0 : 11);
    const look = railPoint(phase.distance + d * (cab ? 65 : 4));
    p.set(eye.x,railY+(cab ? 2.08 : 8.8),eye.z);
    camera.lookAt(look.x,railY+(cab ? 1.25 : .7),look.z);
    camera.updateMatrixWorld(true);
  }, -.001);
  return <group ref={group} name="Logan shuttle" position={[start.x,railY,start.z]} rotation-y={railYaw}>
    <Boxes boxes={track}/>
    <group ref={car}>
      <group position-z={1.335}>
        <TrolleySection name="Front" near={near} livery={livery} cabin={<LoganPassengers/>}
          fallback={<group position-z={5.945} scale-z={2}><TrolleyShell/></group>} />
        <TrolleySection name="Rear" near={near} livery={livery} fallback={<group position-z={-7.28} scale-z={2.44}><TrolleyShell/></group>} />
      </group>
    </group>
  </group>;
}
