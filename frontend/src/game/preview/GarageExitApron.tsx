import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BoxGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Vector3 } from "three";
import { worldSkyLighting } from "../../world/worldSkyLighting";
import preview from "./harborGatePreview.json";
import { gateApproachBoxes, type ApproachBox } from "./harborGateApproach";
import { useWorldStore } from "../../store/world/worldStore";
import { garageBayOpening } from "./garageBayMotion";
import { GARAGE_BAY_DOORS, GARAGE_ENTRY_BAY } from "./garageDoorLayout";

// Bake daylight into the six faces so the outside view needs no extra garage lights.
const approachGeometry = new BoxGeometry();
const normals = approachGeometry.getAttribute("normal");
const daylight = [];
for (let i = 0; i < normals.count; i++) {
  const value = .74 + normals.getY(i) * .21 + normals.getX(i) * .08;
  daylight.push(value, value, value);
}
approachGeometry.setAttribute("color", new Float32BufferAttribute(daylight, 3));
const horizon = worldSkyLighting("foggy_day").horizon;
const threshold = GARAGE_ENTRY_BAY.position[2];

/** A continuous outside floor and visible yard until the server confirms the Harbor spawn. */
export function GarageExitApron({ driving }: { driving: boolean }) {
  const layout = useWorldStore(s => driving && s.map?.map_id === "harbor_gate" ? s.map.authored_layout : undefined);
  const yard = useMemo(() => layout ? gateApproachBoxes(layout) : preview as ApproachBox[], [layout]);
  const group = useRef<Group>(null);
  useFrame(({ camera }) => {
    if (group.current) {
      group.current.visible = driving || camera.position.z >= threshold ||
        GARAGE_BAY_DOORS.some((_, i) => garageBayOpening(i) > 0);
    }
  }, -.3);
  const mesh = useRef<InstancedMesh>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const batch = mesh.current;
    if (!batch) return;
    const matrix = new Matrix4(), tint = new Color(), size = new Vector3();
    yard.forEach(([x,y,z,w,h,d,color,yaw], i) => {
      batch.setMatrixAt(i, matrix.makeRotationY(yaw).scale(size.set(w,h,d)).setPosition(x,y,z));
      batch.setColorAt(i, tint.set(color));
    });
    batch.instanceMatrix.needsUpdate = true;
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
    batch.computeBoundingSphere();
    invalidate();
  }, [invalidate, yard]);
  return <group name="garage-departure-yard" ref={group} visible={driving}>
    <instancedMesh ref={mesh} args={[approachGeometry, undefined, yard.length]}>
      <meshBasicMaterial vertexColors />
    </instancedMesh>
    <mesh position={[0, 50, 310]} rotation-y={Math.PI} renderOrder={-1}>
      <planeGeometry args={[700, 150]} /><meshBasicMaterial color={horizon} />
    </mesh>
  </group>;
}
