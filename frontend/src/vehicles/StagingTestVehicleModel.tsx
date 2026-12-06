import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { useAssetGLTF } from "../assets/useAssetGLTF";
import { useVehiclePhysicsInterpolator } from "../hooks/usePhysicsInterpolator";
import type { StagingTestVehicle } from "./stagingTestVehicles";

export function StagingTestVehicleModel({ entityId, vehicle }: { entityId: string; vehicle: StagingTestVehicle }) {
  const { scene } = useAssetGLTF(vehicle.url, false);
  const body = useRef<Group>(null);
  const { getInterpolated } = useVehiclePhysicsInterpolator(entityId);
  const inverseRotation = useMemo(() => new Quaternion(), []);
  const wheelPose = useMemo(() => new Vector3(), []);
  const fit = useMemo(() => {
    if (!vehicle.transform) return;
    const { origin, rawSize, size, yaw } = vehicle.transform;
    const scale = new Vector3().fromArray(size).divide(new Vector3().fromArray(rawSize));
    return { scale, position: new Vector3().fromArray(origin).negate().multiply(scale), yaw: MathUtils.degToRad(yaw) };
  }, [vehicle.transform]);
  const { root, steering, rolling } = useMemo(() => {
    const root = scene.clone(true);
    root.updateMatrixWorld(true);
    const steering = new Group();
    const rolling = vehicle.wheels.flatMap(definition => {
      const mesh = root.getObjectByName(definition.name);
      if (!mesh) return [];
      const center = new Vector3().fromArray(definition.center);
      const transform = new Matrix4().makeTranslation(-center.x, -center.y, -center.z).multiply(mesh.matrixWorld);
      const pivot = new Group(), spin = new Group();
      pivot.position.copy(center);
      steering.add(pivot);
      pivot.add(spin);
      spin.add(mesh);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(transform);
      return [{ definition, pivot, spin }];
    });
    return { root, steering, rolling };
  }, [scene, vehicle.wheels]);
  useFrame((_, delta) => {
    const pose = getInterpolated(entityId);
    if (!body.current) return;
    body.current.visible = Boolean(pose);
    if (!pose) return;
    body.current.position.fromArray(pose.position);
    body.current.quaternion.fromArray(pose.rotation);
    inverseRotation.copy(body.current.quaternion).invert();

    // Select by physical side and axle position. The authored wheel names
    // disagree with the coordinate-system side on several models.
    const samples = (pose.wheels ?? []).map(wheel => {
      wheelPose.fromArray(wheel.position).sub(body.current!.position).applyQuaternion(inverseRotation);
      return { wheel, left: wheelPose.x < 0, z: wheelPose.z };
    });
    for (const { definition, pivot, spin } of rolling) {
      const wheels = samples.filter(wheel => wheel.left === definition.left);
      const { wheel } = wheels.reduce<typeof wheels[number] | undefined>((nearest, sample) =>
        nearest && Math.abs(nearest.z-definition.center[2]) < Math.abs(sample.z-definition.center[2]) ? nearest : sample,
      undefined) ?? {};
      if (!wheel) continue;
      pivot.rotation.set(0, definition.steers ? (wheel.steer_angle ?? 0) : 0, 0);
      const angle = MathUtils.euclideanModulo(spin.rotation.x + (wheel.wheel_speed ?? 0) * Math.min(delta, .05), 2*Math.PI);
      spin.rotation.set(angle, 0, 0);
    }
  });
  return <group ref={body} visible={false} dispose={null}>
    <group position={[0,-vehicle.originY,0]}>
      {fit ? <group rotation={[0, fit.yaw, 0]}>
        <group position={fit.position} scale={fit.scale}><primitive object={root}/></group>
      </group> : <primitive object={root}/>}
      <primitive object={steering}/>
    </group>
  </group>;
}
