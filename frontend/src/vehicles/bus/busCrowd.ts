import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshLambertMaterial, Quaternion, Vector3 } from "three";
import type { DriverAppearance } from "../../game/characters/driverAppearance";
import { busDriverSpot, practiceSpots, standingSpots, type BusSpot } from "./busLayout.ts";

export type BusOccupant = { spot: BusSpot; look: DriverAppearance };
type Point = [number, number, number];
type Ring = [height: number, width: number, depth: number, forward?: number];

function attire(body: DriverAppearance["body"], skin: string, hair: string, hairStyle: DriverAppearance["hairStyle"],
  top: string, bottom: string, cap?: string): DriverAppearance {
  return { body, skin, hair, hairStyle, top, bottom, headwear: cap ? "hat" : "none", headwearColor: cap ?? hair };
}

const commuters = [
  attire("female", "#b97b52", "#36272b", "long", "#de9f48", "#3d4756"),
  attire("male", "#ebad89", "#573931", "short", "#54878d", "#343749", "#cc7561"),
  attire("neutral", "#7f4934", "#282328", "short", "#dddfd0", "#496083"),
  attire("female", "#e8b897", "#bb7647", "long", "#a44e54", "#423651"),
  attire("male", "#b06e4b", "#a6a19a", "none", "#5b759c", "#685854"),
  attire("female", "#7d4b36", "#241e22", "short", "#629784", "#413933"),
  attire("male", "#e2a476", "#764c30", "short", "#c2795c", "#49505d"),
];

export function practicePassengers(count: number): BusOccupant[] {
  return practiceSpots.slice(0, Math.max(0, count)).map((spot, index) => ({ spot, look: commuters[index] }));
}
export const defaultPassenger = (index: number) => commuters[(index + 3) % commuters.length];

/** One indexed draw covers all remote riders, practice passengers and
 * overhead grips. No per-person material or per-frame vertex work. */
export function createBusCrowd(people: readonly BusOccupant[]) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const color = new Color(), point = new Vector3(), origin = new Vector3();
  const up = new Vector3(0, 1, 0), rotation = new Quaternion();
  const profile = (tint: string, center: Point, rings: Ring[], sides = 8, axis?: Quaternion) => {
    const start = positions.length / 3;
    color.set(tint);
    for (const [y, width, depth, offset = 0] of rings) {
      for (let i = 0; i < sides; i++) {
        const angle = i * 2 * Math.PI / sides;
        point.set(Math.sin(angle) * width, y, Math.cos(angle) * depth + offset);
        if (axis) point.applyQuaternion(axis);
        positions.push(origin.x + center[0] + point.x, origin.y + center[1] + point.y, origin.z + center[2] + point.z);
        colors.push(color.r, color.g, color.b);
      }
    }
    for (let j = 0; j < rings.length - 1; j++) {
      const row = start + j * sides;
      for (let i = 0; i < sides; i++) {
        const a = row + i, b = row + (i + 1) % sides;
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    const end = start + (rings.length - 1) * sides;
    for (let i = 1; i < sides - 1; i++) indices.push(start, start + i + 1, start + i, end, end + i, end + i + 1);
  };
  const tube = (tint: string, from: Point, to: Point, radius: number, tip = radius) => {
    point.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const length = point.length();
    rotation.setFromUnitVectors(up, point.normalize());
    profile(tint, from, [[0, radius, radius], [length, tip, tip]], 7, rotation);
  };

  // Existing overhead rail at x=-.365, y=2.186. Grip centres also provide
  // the IK targets used by the local hero.
  for (const spot of standingSpots) {
    origin.fromArray(spot.position);
    const [x, y, z] = spot.right;
    tube("#f0b742", [x, y, z - .079], [x, y, z + .079], .016);
    for (const s of [-1, 1]) tube("#ecad3b", [x, y, z + s * .072], [x, 2.186 - spot.floor, z], .012);
    tube("#45525a", [x, 2.186 - spot.floor, z - .03], [x, 2.186 - spot.floor, z + .03], .028);
  }

  for (const { spot, look } of people) {
    origin.fromArray(spot.position);
    const { skin, hair, top, bottom } = look;
    const standing = spot.standing, driving = spot === busDriverSpot;
    const floor = spot.floor - spot.position[1], hip = standing ? .93 : .09;
    const shoulder = look.body === "female" ? .157 : look.body === "male" ? .185 : .17;
    const chest = hip + (look.body === "female" ? .435 : .49), eye = chest + .218;
    profile(bottom, [0, hip, 0], [[-.09, .135, .086], [0, .16, .108], [.09, .143, .093]]);
    profile(top, [0, hip, 0], [
      [.035, .16, .113], [.18, shoulder * .8, .095], [chest - hip - .09, shoulder, .115],
      [chest - hip, shoulder, .087], [chest - hip + .045, .068, .064],
    ], 10);
    tube(skin, [0, chest, 0], [0, eye - .07, 0], .054);
    tube(top, [0, chest + .027, 0], [0, chest + .062, 0], .079, .066);
    profile(skin, [0, eye, 0], [[-.12, .047, .05, .037], [-.082, .077, .08, .015],
      [0, .091, .095], [.081, .081, .083], [.122, .045, .048]], 10);
    tube(skin, [0, eye, .08], [0, eye - .033, .111], .012, .016);
    tube("#8c5346", [-.019, eye - .065, .093], [.019, eye - .065, .093], .004);
    if (look.hairStyle !== "none") {
      profile(hair, [0, eye, -.012], [[0, .097, .068, -.028], [.055, .102, .11],
        [.111, .085, .094], [.14, .04, .048]], 10);
      const long = look.hairStyle === "long";
      profile(hair, [0, eye, -.077], [[long ? -.26 : -.086, long ? .121 : .065, .038],
        [-.025, .098, .051], [.06, .093, .047]]);
    }
    if (look.headwear === "hat") {
      profile(look.headwearColor, [0, eye, 0], [[.046, .104, .118], [.117, .099, .108], [.15, .058, .066]]);
      profile(look.headwearColor, [0, eye + .044, .104], [[0, .091, .075], [.012, .09, .075]]);
    }
    for (const side of [-1, 1]) {
      tube("#302526", [side * .028, eye, .088], [side * .043, eye, .085], .006);
      tube(skin, [side * .089, eye - .032, -.003], [side * .089, eye + .009, -.003], .016);
      const x = .11 * side, z = standing ? -.04 + side * .055 : .423;
      const knee: Point = [x, standing ? .51 : .075, standing ? z + .042 : .39];
      tube(bottom, [x * .82, hip, 0], knee, .089, .073);
      tube(bottom, [x, knee[1] + .027, knee[2]], [x, floor + .077, z], .072, .047);
      profile("#37353a", [x, floor, z], [[0, .061, .127, .062], [.048, .063, .129, .062], [.104, .052, .061]]);
      const hand = side > 0 ? spot.left : spot.right;
      const elbow: Point = standing && side < 0 ? [-.252, 1.406, .18]
        : [side * .204, chest - .235, driving ? .135 : .016];
      tube(top, [side * (shoulder - .017), chest - .012, 0], elbow, .067, .05);
      tube(top, elbow, [hand[0], hand[1], hand[2] - .037], .051, .032);
      tube(skin, [hand[0], hand[1], hand[2] - .059], [hand[0], hand[1], hand[2] + .042], .034, .029);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const material = new MeshLambertMaterial({ vertexColors: true, emissive: "#171416" });
  const mesh = new Mesh(geometry, material);
  mesh.name = "city-bus-passengers-and-hand-straps";
  mesh.raycast = () => {};
  return { mesh, dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); } };
}
