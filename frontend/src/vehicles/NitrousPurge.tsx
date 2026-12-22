import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, InstancedMesh, Object3D, Vector3 } from "three";
import { useFleetPoseReader } from "../hooks/usePhysicsInterpolator";
import { VehicleFlags } from "../store/input/protocol/inputMasks";
import type { RosterEntity } from "./rosterSelector";
import { hasNitrousFit } from "./nitrousFits";
import { purgePulse } from "./nitrousPulse";
import { writeInstanceMatrix } from "./writeInstanceMatrix";

import { useConnectionView } from "../store/session/networkViews";
import { useKits } from "./nitrousInventory";
import { placeWisp, ports, wisps, mistVertex, mistFragment } from "./purgePorts";
import { placeModel } from "./tools/roadLamps";

export function NitrousPurge({cars}: {cars:RosterEntity[]}) {
  const batch = useRef<InstancedMesh>(null);
  const owner = useConnectionView(s=>s.playerId);
  const selected = useKits(s=>s.brz.port);
  const read = useFleetPoseReader();
  const rows = useMemo(() => cars.filter(car => car.collider && hasNitrousFit(car.vehicle_id ?? "")),[cars]);
  const pulses = useRef(new Map<string,{active:boolean;start:number}>());
  useEffect(()=>{
    for (const id of pulses.current.keys()) if (!rows.some(car=>car.id===id)) pulses.current.delete(id);
  },[rows]);
  const {body,puff,offset} = useMemo(()=>({body:new Object3D(),puff:new Object3D(),offset:new Vector3()}),[]);
  useFrame(({clock})=>{
    const mesh = batch.current;
    if (!mesh) return;
    let count = 0;
    const now = clock.elapsedTime;
    for (const car of rows) {
      const pose = read(car.id), shape = car.collider;
      if (!pose || !shape) continue;
      let row = pulses.current.get(car.id);
      if (!row) { row={active:false,start:-1}; pulses.current.set(car.id,row); }
      const active = !!((pose.vehicle_mask ?? 0) & VehicleFlags.BOOST) && !pose.guard?.remaining_s && !pose.combat?.stun_remaining;
      if (active && !row.active) row.start = now;
      row.active = active;
      const pulse = purgePulse(now,row.start);
      if (!pulse) continue;
      body.position.fromArray(pose.position);
      body.quaternion.fromArray(pose.rotation);
      const port=car.vehicle_id==="brz" ? ports[owner===car.id ? selected : "Fenders"] : undefined;
      if (port) placeModel(body,car,offset);
      else body.updateMatrix();
      const [x,y,z] = shape.chassis_offset, [w,h,l] = shape.chassis_half_extents;
      for (let side=-1;side<=1;side+=2) for (let i=0;i<(port ? wisps : 9);i++) {
        if (port) placeWisp(puff,port,side,i,now-row.start,pulse);
        else {
          const phase = (i/9 + (now-row.start)*3.2)%1;
          const distance = phase*(.42+pulse);
          const width = (.02+.116*phase)*Math.sqrt(pulse)*(1-phase**4);
          puff.position.set(x+side*(.86*w+distance*.62), y+.26*h+distance,
            z+.57*l-distance*.26+.025*Math.sin(i*7+now*30));
          puff.rotation.set(0,0,-side*.57);
          puff.scale.set(width,width*2.6,width);
          puff.updateMatrix();
        }
        puff.matrix.premultiply(body.matrix);
        writeInstanceMatrix(mesh,count++,puff.matrix);
      }
    }
    mesh.count=count;
    if (count) mesh.instanceMatrix.needsUpdate=true;
  });
  return rows.length ? <instancedMesh ref={batch} args={[undefined,undefined,rows.length*wisps*2]} count={0} frustumCulled={false}>
    <planeGeometry args={[2,2]}/>
    <shaderMaterial vertexShader={mistVertex} fragmentShader={mistFragment} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false}/>
  </instancedMesh> : null;
}
