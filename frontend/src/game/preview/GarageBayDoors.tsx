import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import { useLoader, useThree } from "@react-three/fiber";
import {
  Color, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, type BufferGeometry,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";

export type GarageBayPlacement = {
  /** Floor center of the shutter. Local +Z faces into the room. */
  position: readonly [number, number, number];
  yaw: number;
  /** Clear opening in metres, excluding the 12 cm jambs and 20 cm header. */
  width?: number;
  height?: number;
};

type Props = { bays: readonly GarageBayPlacement[] };
const shutterUrl = "/open-art/garage/garage-door/garage-door.gltf";
// The donor's two narrow side tabs extend to 2.967 m. Its full-width sheet ends at 2.84 m.
const donorWidth = 2.60, donorHeight = 2.84;
const defaultHeight = 2.967;
const frameParts = 8;

function positionDoor(door: Object3D, bay: GarageBayPlacement) {
  door.position.set(...bay.position);
  door.rotation.y = bay.yaw;
  door.updateMatrix();
}

function GarageBayFrames({ bays }: Props) {
  const frames = useRef<InstancedMesh>(null);
  const lamps = useRef<InstancedMesh>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const frame = frames.current, lamp = lamps.current;
    if (!frame || !lamp) return;
    const door = new Object3D(), part = new Object3D(), matrix = new Matrix4(), tint = new Color();
    function place(mesh: InstancedMesh, i: number, x: number, y: number, z: number,
      w: number, h: number, d: number, angle = 0) {
      part.position.set(x, y, z);
      part.rotation.z = angle;
      part.scale.set(w, h, d);
      part.updateMatrix();
      mesh.setMatrixAt(i, matrix.multiplyMatrices(door.matrix, part.matrix));
    }
    bays.forEach((bay, i) => {
      positionDoor(door, bay);
      const w = bay.width ?? donorWidth, h = bay.height ?? defaultHeight;
      const first = i * frameParts;
      for (const [j, side] of [-1, 1].entries()) {
        place(frame, first + j, side * (w / 2 + .06), h / 2, -.01, .12, h, .20);
        frame.setColorAt(first + j, tint.set("#675444"));
        // Machined guide and kick plate stay outside the existing clear width.
        place(frame, first + j + 2, side * (w / 2 + .023), h / 2, .095, .026, h, .024);
        frame.setColorAt(first + j + 2, tint.set("#f3bc76"));
        place(frame, first + j + 4, side * (w / 2 + .063), .26, .113, .106, .52, .032);
        frame.setColorAt(first + j + 4, tint.set("#916944"));
      }
      // The sheet coils inside this housing above the opening.
      const hood = .58 * h / donorHeight;
      place(frame, first + 6, 0, h + hood / 2, .20, w + .24, hood, .61);
      frame.setColorAt(first + 6, tint.set("#554f48"));
      // Bridge the slab's 16 mm inset below the closed door without a raised lip.
      place(frame, first + 7, 0, -.014, 0, w + .24, .03, .20);
      frame.setColorAt(first + 7, tint.set("#544937"));
      place(lamp, i, 0, h + .12, .52, .054, w * .56, .054, Math.PI / 2);
    });
    frame.instanceMatrix.needsUpdate = true;
    if (frame.instanceColor) frame.instanceColor.needsUpdate = true;
    lamp.instanceMatrix.needsUpdate = true;
    frame.computeBoundingSphere();
    lamp.computeBoundingSphere();
    invalidate();
  }, [bays, invalidate]);
  return <>
    <instancedMesh ref={frames} name="garage-bay-frames" args={[undefined, undefined, bays.length * frameParts]}>
      <boxGeometry />
      <meshStandardMaterial metalness={.57} roughness={.36} emissive="#241c15" />
    </instancedMesh>
    <instancedMesh ref={lamps} name="garage-bay-lamps" args={[undefined, undefined, bays.length]}>
      <cylinderGeometry args={[.5, .5, 1, 8]} />
      <meshBasicMaterial color="#ffe3b5" />
    </instancedMesh>
  </>;
}

function ShutterSheets({ bays, geometry, finish, name, sourceMatrix }: Props & {
  geometry: BufferGeometry; finish: MeshStandardMaterial; name: string; sourceMatrix?: Matrix4;
}) {
  const ref = useRef<InstancedMesh>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const sheets = ref.current;
    if (!sheets) return;
    const door = new Object3D(), matrix = new Matrix4();
    bays.forEach((bay, i) => {
      door.scale.set((bay.width ?? donorWidth) / donorWidth, (bay.height ?? defaultHeight) / donorHeight, 1);
      positionDoor(door, bay);
      matrix.copy(door.matrix);
      if (sourceMatrix) matrix.multiply(sourceMatrix);
      sheets.setMatrixAt(i, matrix);
    });
    sheets.instanceMatrix.needsUpdate = true;
    sheets.computeBoundingSphere();
    // Shader-deformed coils fit inside the static header.
    if (sheets.boundingSphere) sheets.boundingSphere.radius += .8;
    invalidate();
    return () => { sheets.dispose(); };
  }, [bays, geometry, finish, sourceMatrix, invalidate]);
  return <instancedMesh ref={ref} name={name} args={[geometry, finish, bays.length]} dispose={null} />;
}

// The menu shows static doors. Only the installed world moves its shutters.
function GarageBaySlats({ bays }: Props) {
  const panel = useMemo(() => {
    const rows = 18 * 4;
    const geometry = new PlaneGeometry(donorWidth, donorHeight, 1, rows).translate(0, donorHeight / 2, 0);
    const position = geometry.attributes.position;
    const profile = [-.008, -.012, -.039, -.04];
    for (let i = 0; i < position.count; i++) {
      const course = Math.round(position.getY(i) * rows / donorHeight);
      position.setZ(i, profile[course % profile.length]);
    }
    geometry.computeVertexNormals();
    return geometry;
  }, []);
  const finish = useMemo(() => new MeshStandardMaterial({
    color: "#727674", emissive: "#33312d", metalness: .42, roughness: .68, side: DoubleSide,
  }), []);
  useLayoutEffect(() => () => panel.dispose(), [panel]);
  useLayoutEffect(() => () => finish.dispose(), [finish]);
  return <ShutterSheets bays={bays} geometry={panel} finish={finish} name="garage-bay-slats" />;
}

function GarageBayShutters({ bays }: Props) {
  const { scene } = useLoader(GLTFLoader, shutterUrl);
  const source = scene.getObjectByProperty("isMesh", true);
  const finish = useMemo(() => {
    if (!(source instanceof Mesh) || !(source.material instanceof MeshStandardMaterial)) return;
    source.updateWorldMatrix(true, false);
    const material = source.material.clone();
    material.emissiveMap = material.map;
    material.emissive.setRGB(.23, .18, .13);
    return material;
  }, [source]);
  useLayoutEffect(() => () => finish?.dispose(), [finish]);
  if (!(source instanceof Mesh) || !finish) return <GarageBaySlats bays={bays} />;
  return <ShutterSheets bays={bays} geometry={source.geometry} sourceMatrix={source.matrixWorld}
    finish={finish} name="garage-bay-shutters" />;
}

export function GarageBayDoors({ bays, detailed = true }: Props & { detailed?: boolean }) {
  if (!bays.length) return null;
  const slats = <GarageBaySlats bays={bays} />;
  return <group name="garage-bay-doors">
    <GarageBayFrames bays={bays} />
    {detailed ? <AssetBoundary resetKey={shutterUrl} fallback={slats}>
      <Suspense fallback={slats}><GarageBayShutters bays={bays} /></Suspense>
    </AssetBoundary> : slats}
  </group>;
}
