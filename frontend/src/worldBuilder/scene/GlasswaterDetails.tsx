import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { gallerySharks, glassCoursePoint } from "../generation/glasswaterCourse.mjs";

type Point = [number, number, number];
type BodyRing = [depth: number, width: number, height: number];

function makeSharkGeometry() {
  const vertices: number[] = [];
  const rings: BodyRing[] = [
    [-2.3, 0.03, 0.12],
    [-1.45, 0.13, 0.2],
    [-0.4, 0.43, 0.43],
    [0.55, 0.56, 0.52],
    [1.25, 0.42, 0.38],
    [1.85, 0.19, 0.14],
    [2, 0.035, 0.04],
  ];

  function addTriangle(a: Point, b: Point, c: Point) {
    vertices.push(...a, ...b, ...c);
  }

  function ringVertex([depth, width, height]: BodyRing, side: number): Point {
    const angle = side * Math.PI / 4;
    return [width * Math.cos(angle), height * Math.sin(angle), depth];
  }

  for (let index = 1; index < rings.length; index++) {
    const previous = rings[index - 1];
    const current = rings[index];
    for (let side = 0; side < 8; side++) {
      const a = ringVertex(previous, side);
      const b = ringVertex(previous, side + 1);
      const c = ringVertex(current, side);
      const d = ringVertex(current, side + 1);
      addTriangle(a, b, c);
      addTriangle(c, b, d);
    }
  }

  // Dorsal fin, two tail lobes, and the paired pectoral fins.
  addTriangle([0, 0.33, -0.72], [0, 1.12, -0.54], [0, 0.43, 0.39]);
  addTriangle([0, 0.10, -1.85], [0, 0.89, -2.90], [0, -0.13, -2.23]);
  addTriangle([0, -0.13, -1.96], [0, -0.58, -2.73], [0, 0.1, -2.23]);
  for (const side of [-1, 1]) {
    addTriangle(
      [side * 0.33, -0.12, -0.5],
      [side * 1.3, -0.27, -0.68],
      [side * 0.41, -0.05, 0.57],
    );
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

interface SharkProps {
  anchor: [number, number, number, number];
  index: number;
  geometry: BufferGeometry;
}

function Shark({ anchor, index, geometry }: SharkProps) {
  const group = useRef<Group>(null);

  useFrame(({ clock }) => {
    const shark = group.current;
    if (!shark) return;

    const phase = clock.elapsedTime * 0.3 + index * 1.9;
    const [x, y, z, heading] = anchor;
    const forward = 4.2 * Math.sin(phase);
    const sideways = 1.1 * Math.cos(phase);

    shark.position.set(
      x + Math.sin(heading) * forward + Math.cos(heading) * sideways,
      y + 0.35 * Math.sin(phase * 0.82),
      z + Math.cos(heading) * forward - Math.sin(heading) * sideways,
    );
    shark.rotation.y = heading + Math.atan2(-1.1 * Math.sin(phase), 4.2 * Math.cos(phase));
    shark.rotation.z = 0.06 * Math.sin(phase);
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} dispose={null}>
        <meshStandardMaterial color="#627a83" roughness={0.76} side={DoubleSide} />
      </mesh>
    </group>
  );
}

export function GlasswaterDetails({ objects }: { objects: LayoutObject[] }) {
  const segments = useMemo(() => {
    const roadSegments = objects
      .filter(object => object.id.startsWith("south-bay-glass-run-road-"))
      .map(object => Number(object.id.split("-").at(-1)));
    return new Set(roadSegments);
  }, [objects]);

  const sharkGeometry = useMemo(() => makeSharkGeometry(), []);
  useEffect(() => () => sharkGeometry.dispose(), [sharkGeometry]);

  return (
    <>
      {gallerySharks.map((anchor, index) => segments.has(19 + index * 3) && (
        <Shark key={index} index={index} anchor={anchor} geometry={sharkGeometry} />
      ))}

      {[...segments].filter(index => index % 4 === 0).map(index => {
        const position = glassCoursePoint(index);
        const before = glassCoursePoint(index - 1);
        const after = glassCoursePoint(index + 1);
        const heading = Math.atan2(after[0] - before[0], after[2] - before[2]);
        const amber = index === 36;

        return (
          <group key={index} position={position} rotation={[0, heading, 0]}>
            {[-1, 1].map(side => (
              <mesh key={side} position={[side * 4.25, 1.5, 0]}>
                <boxGeometry args={[0.16, 3, 0.24]} />
                <meshStandardMaterial
                  emissive={amber ? "#e6b644" : "#46b5a7"}
                  color={amber ? "#ffe1a0" : "#9be4df"}
                  emissiveIntensity={0.7}
                />
              </mesh>
            ))}
          </group>
        );
      })}
    </>
  );
}
