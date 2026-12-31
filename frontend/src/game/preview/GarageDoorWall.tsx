import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Box3, Frustum, Group, InstancedMesh, Matrix4, Vector3, type Material } from "three";
import { GarageBayDoors } from "./GarageBayDoors";
import { GaragePersonnelDoors } from "./GaragePersonnelDoors";
import { GARAGE_BAY_DOORS, GARAGE_PERSONNEL_DOORS, garageDoorWallBounds, garageDoorWallPanels, garageSideReturn } from "./garageDoorLayout";

const bounds = new Box3(new Vector3(...garageDoorWallBounds.min), new Vector3(...garageDoorWallBounds.max));

export function GarageDoorWall({ surface, detailed, cullOutsideShot = false }: { surface?: Material; detailed: boolean; cullOutsideShot?: boolean }) {
  const group = useRef<Group>(null);
  const view = useMemo(() => ({ frustum: new Frustum(), projection: new Matrix4(), previous: new Matrix4() }), []);
  const valid = useRef(false);
  useFrame(({ camera }) => {
    if (!group.current || !cullOutsideShot) return;
    camera.updateWorldMatrix(true, false);
    view.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (valid.current && view.previous.equals(view.projection)) return;
    valid.current = true;
    view.previous.copy(view.projection);
    group.current.visible = view.frustum.setFromProjectionMatrix(view.projection).intersectsBox(bounds);
  }, -.4);
  // Vehicle mode can use other cameras for reflections, which need their own frustum.
  useLayoutEffect(() => {
    valid.current = false;
    if (group.current) group.current.visible = true;
  }, [view, cullOutsideShot]);
  const infill = useRef<InstancedMesh>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const wall = infill.current;
    if (!wall) return;
    const matrix = new Matrix4();
    garageDoorWallPanels.forEach(({ center, size }, i) => {
      // Overlap the return at the roofline to keep the bright sky behind
      // the wall even from a low chase camera looking up at the lintel.
      const overlap = .48;
      matrix.makeScale(size[0], size[1] + overlap, size[2])
        .setPosition(center[0], center[1] + overlap / 2, center[2]);
      wall.setMatrixAt(i, matrix);
    });
    wall.instanceMatrix.needsUpdate = true;
    wall.computeBoundingSphere();
    invalidate();
  }, [invalidate]);
  return <>
    <mesh name="garage-side-return" position={garageSideReturn.center} material={surface}>
      <boxGeometry args={garageSideReturn.size} />
      {!surface && <meshStandardMaterial color="#4e4840" roughness={.78} />}
    </mesh>
    <group ref={group} name="garage-door-wall">
      <instancedMesh ref={infill} name="garage-bay-wall-infill" args={[undefined, undefined, garageDoorWallPanels.length]} material={surface}>
        <boxGeometry />
        {!surface && <meshStandardMaterial color="#4e4840" roughness={.78} />}
      </instancedMesh>
      <GarageBayDoors bays={GARAGE_BAY_DOORS} detailed={detailed} />
      <GaragePersonnelDoors placements={GARAGE_PERSONNEL_DOORS} />
    </group>
  </>;
}
