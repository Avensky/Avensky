import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import { useNetworkStore } from "../../store/session/networkStore";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import { anchovyGeometry, baitfishPose, bottlenoseGeometry, dolphinPose,
  dolphinWakeGeometry, kelpSchool, laJollaPod, schoolCourse } from "../coastalWildlife";
import { swellHeight } from "../coastalWaves";
import { smooth } from "../weather";

const sightRange = { fast: 140, balanced: 210, original: 270 };

export function CoastalWildlife({ tiles }: { tiles: LayoutObject[] }) {
  const pod = useRef<Group>(null);
  const wakes = useRef<InstancedMesh>(null);
  const fish = useRef<InstancedMesh>(null);
  const fishBody = useMemo(() => anchovyGeometry(), []);
  const fishMaterial = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .07 }), []);
  const fishPoseRef = useRef<Mesh | null>(null);
  useEffect(() => () => { fishBody.dispose(); fishMaterial.dispose(); }, [fishBody, fishMaterial]);
  const transform = useMemo(() => new Object3D(), []);
  const ripple = useMemo(() => dolphinWakeGeometry(), []);
  useEffect(() => () => ripple.dispose(), [ripple]);
  const reduced = useMemo(() => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const quality = useRenderSettingsStore(s => s.cityQuality);
  const geometry = useMemo(() => bottlenoseGeometry(), []);
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: .38 }), []);
  const nearbyWater = useMemo(() => tiles.filter(tile =>
    Math.abs(tile.position[0] - laJollaPod.x) <= tile.size[0] / 2 + 30 &&
    Math.abs(tile.position[2] - laJollaPod.z) <= tile.size[2] / 2 + 30), [tiles]);
  const fishWater = useMemo(() => nearbyWater.find(({position, size}) =>
    Math.abs(position[0] - kelpSchool.x) + 5 < size[0] / 2 &&
    Math.abs(position[2] - kelpSchool.z) + 5 < size[2] / 2), [nearbyWater]);
  const anchor = useRef({ scene: NaN, elapsed: 0 });
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame(({ camera, clock }) => {
    const group = pod.current;
    const wake = wakes.current;
    const school = fish.current;
    if (!group || !wake || !school) return;
    school.visible = false;
    wake.visible = false;
    const { x, y, z } = camera.position;
    group.visible = (x - laJollaPod.x) ** 2 + (z - laJollaPod.z) ** 2 + y ** 2 < sightRange[quality] ** 2;
    if (!group.visible) return;
    const { connected, snapshot } = useNetworkStore.getState();
    const waterTime = vehiclePresentationSeconds(snapshot);
    const elapsed = clock.elapsedTime;
    if (anchor.current.scene !== waterTime) {
      anchor.current.scene = waterTime;
      anchor.current.elapsed = elapsed;
    }
    const still = reduced?.matches || usePreferencesStore.getState().reducedMotion;
    // The offline geographic viewer holds weather at its selected time while wildlife keeps swimming.
    const seconds = still ? 0 : connected ? waterTime : waterTime + elapsed - anchor.current.elapsed;
    const fishDatum = fishWater ? fishWater.position[1] + fishWater.size[1] : 0;
    school.visible = !!fishWater && y < fishDatum + 1.6 && (x-kelpSchool.x)**2 + (z-kelpSchool.z)**2 < 42**2;
    if (school.visible) {
      const fishTransform = fishPoseRef.current ??= new Mesh(school.geometry, school.material);
      const course = schoolCourse(seconds);
      const wave = swellHeight(course.x, course.z, waterTime);
      for (let i = 0; i < kelpSchool.count; i++) {
        const p = baitfishPose(i, seconds, course, wave);
        fishTransform.position.set(p.x, fishDatum + p.y, p.z);
        fishTransform.rotation.set(0, p.yaw, p.roll, "YXZ");
        fishTransform.scale.setScalar(p.scale);
        fishTransform.updateMatrix();
        school.setMatrixAt(i, fishTransform.matrix);
        fishTransform.morphTargetInfluences![0] = still ? 0 : p.tail;
        school.setMorphAt(i, fishTransform);
      }
      school.instanceMatrix.needsUpdate = true;
      school.morphTexture!.needsUpdate = true;
    }
    let rolls = 0;
    for (let i = 0; i < group.children.length; i++) {
      const swimmer = group.children[i] as Mesh;
      const pose = dolphinPose(i, seconds, waterTime);
      const tile = nearbyWater.find(({position, size}) =>
        Math.abs(position[0] - pose.x) <= size[0] / 2 && Math.abs(position[2] - pose.z) <= size[2] / 2);
      swimmer.visible = !!tile;
      if (!tile) continue;
      swimmer.position.set(pose.x, pose.y + tile.position[1] + tile.size[1], pose.z);
      swimmer.rotation.set(pose.pitch, pose.yaw, 0, "YXZ");
      swimmer.morphTargetInfluences![0] = still ? 0 : pose.tail;
      const strength = smooth(-.62, .10, pose.y - pose.surface);
      if (strength <= .025) continue;
      const dx = swellHeight(pose.x + 1, pose.z, waterTime) - pose.surface;
      const dz = swellHeight(pose.x, pose.z + 1, waterTime) - pose.surface;
      const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw);
      transform.position.set(pose.x, tile.position[1] + tile.size[1] + pose.surface + .022, pose.z);
      transform.rotation.set(-Math.atan(dx*sin + dz*cos), pose.yaw, Math.atan(dx*cos - dz*sin), "YXZ");
      transform.scale.setScalar(pose.scale * Math.sqrt(strength));
      transform.updateMatrix();
      wake.setMatrixAt(rolls++, transform.matrix);
    }
    wake.count = rolls;
    wake.instanceMatrix.needsUpdate = rolls > 0;
    wake.visible = rolls > 0;
  });
  return <>
    <group ref={pod} name="la-jolla-coastal-dolphins" visible={false} dispose={null}>
      {laJollaPod.members.map(({scale}, i) => <mesh key={i} name={`coastal-bottlenose-${i + 1}`}
        args={[geometry, material]} scale={scale} raycast={() => {}} />)}
    </group>
    <instancedMesh ref={wakes} args={[ripple, undefined, laJollaPod.members.length]} name="dolphin-surface-ripples"
      frustumCulled={false} visible={false} raycast={() => {}}>
      <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={.5} />
    </instancedMesh>
    <instancedMesh ref={fish} args={[fishBody, fishMaterial, kelpSchool.count]} name="la-jolla-baitfish-school"
      frustumCulled={false} visible={false} raycast={() => {}} />
  </>;
}
