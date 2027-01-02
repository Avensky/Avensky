import { mountWorkShell } from "./workShell.ts";
import { syncWorkHopperLamps } from "./workLampLenses.ts";
import {
  BufferGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, Vector3, type Object3D,
} from "three";

// The original traffic models bake even the hydraulic hardware into one
// indexed draw. Ranges here are inclusive triangle numbers on those exact
// draws. Dimensions are in their original centimetres, +Y aft, +Z up.
type Ranges = [number, number][];
type Point = [number, number];
const pin = (v: Point) => new Vector3(0, ...v);
const axis = new Vector3(1, 0, 0);
const ease = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

function at(g: BufferGeometry, triangle: number, x: number, y: number, z: number) {
  const p = g.attributes.position, i = g.index!.getX(3 * triangle);
  return Math.abs(p.getX(i) - x) < .001 && Math.abs(p.getY(i) - y) < .001 && Math.abs(p.getZ(i) - z) < .001;
}

function matches(g: BufferGeometry, bucket: boolean) {
  const n = g.attributes.position?.count;
  if (g.groups.length || g.drawRange.start || g.drawRange.count < (g.index?.count ?? 0)) return false;
  return bucket ? n === 6704 && g.index?.count === 15477 &&
    at(g, 1485, 47.352, 442.2102, 268.6533) && at(g, 1765, -19.3063, -341.1067, 298.0601) &&
    at(g, 4184, -104.3054, -105.7052, 61.5921) && at(g, 4838, 39.3731, 419.2242, 344.5799)
    : n === 6258 && g.index?.count === 13338 &&
    at(g, 232, -116.0763, 382.5298, 99.295) && at(g, 1304, 116.9234, 370.1331, 123.4208) &&
    at(g, 2432, -116.0763, 437.0107, 211.5206) && at(g, 2462, -111.7947, 364.3943, 312.9291);
}

function split(mesh: Mesh) {
  const original = mesh.geometry, index = original.index!;
  const moving = new Uint8Array(index.count / 3), parts: Mesh[] = [];
  function extract(name: string, ranges: Ranges) {
    const faces: number[] = [];
    for (const [start,end] of ranges) for (let i = start; i <= end; i++) {
      moving[i] = 1;
      faces.push(index.getX(3*i), index.getX(3*i+1), index.getX(3*i+2));
    }
    // Copy just these triangles, including their original UVs and normals.
    const selected = new BufferGeometry();
    selected.attributes = original.attributes;
    selected.setIndex(faces);
    const part = new Mesh(selected.toNonIndexed(), mesh.material);
    part.name = name;
    part.castShadow = mesh.castShadow;
    part.receiveShadow = mesh.receiveShadow;
    mesh.add(part);
    parts.push(part);
    return part;
  }
  function mount() {
    const shell = original.clone(), remaining: number[] = [];
    for (let i = 0; i < index.count; i++) if (!moving[Math.floor(i / 3)]) remaining.push(index.getX(i));
    shell.setIndex(remaining);
    mountWorkShell(mesh, shell);
    return () => {
      if (mesh.geometry === shell) mesh.geometry = original;
      shell.dispose();
      for (const part of parts) {
        part.removeFromParent();
        part.geometry.dispose();
      }
    };
  }
  return { extract, mount };
}

// Keep both ends seated on their pins, letting the rod move inside the
// barrel. Rebuild each transform from the parked pose for reversible seeks.
function hinge(part: Mesh, pivot: Vector3, angle: number, end = pivot) {
  part.rotation.x = angle;
  part.position.copy(pivot).applyAxisAngle(axis, angle).negate().add(end);
}
function ram(base: Point, tip: Point, barrel: Mesh, rod: Mesh) {
  const a = pin(base), b = pin(tip), end = new Vector3();
  const rest = Math.atan2(b.z - a.z, b.y - a.y);
  return (pivot: Vector3, angle: number) => {
    end.copy(b).sub(pivot).applyAxisAngle(axis, angle).add(pivot);
    const swing = Math.atan2(end.z - a.z, end.y - a.y) - rest;
    hinge(barrel, a, swing);
    hinge(rod, b, swing, end);
  };
}

function refuseLift(mesh: Mesh) {
  const { extract, mount } = split(mesh);
  const gate = extract("Refuse hopper", [[0,4],[192,337],[1205,1209],[1290,1303],[2358,2399],[2432,2467],[4144,4157]]);
  const barrels = extract("Hopper barrels", [[18,23],[1212,1217],[1304,1315],[4158,4169]]);
  const rods = extract("Hopper rods", [[1278,1289],[4132,4143]]);
  const lift = ram([370.1,123.4], [370.5,271.7], barrels, rods);
  const pivot = pin([356,325]);
  const restore = mount();
  return {
    label: "Rear hopper", seconds: 4,
    stops: [{ name: "Closed", at: 0 }, { name: "Half", at: .5 }, { name: "Open", at: 1 }],
    set(t: number) {
      const angle = ease(t) * Math.PI / 5;
      hinge(gate, pivot, angle);
      syncWorkHopperLamps(mesh, gate);
      lift(pivot, angle);
    },
    reset() { syncWorkHopperLamps(mesh); restore(); },
  };
}

function utilityLift(mesh: Mesh) {
  const { extract, mount } = split(mesh);
  const boom = extract("Upper boom", [[1749,1764],[1781,1881],[4858,4873],[4890,4920]]);
  const baskets = extract("Level baskets", [[1485,1540],[1721,1748],[4328,4555],[4818,4857]]);
  const barrel = extract("Boom barrel", [[1948,1983],[4138,4161],[4961,4984],[5041,5112],[5115,5130]]);
  const rod = extract("Boom rod", [[5131,5158]]);
  const lift = ram([-59.892,323.151], [-297.655,322.757], barrel, rod);
  const elbow = pin([-346.556,298.066]), tip = pin([416.242,348.661]);

  // Extend the four steel feet from the original diagonal sleeves. The
  // authored end plates tuck against the sleeve ends in the parked pose.
  const stock = new MeshStandardMaterial({ color: 0xb3c1cb, roughness: .25, metalness: .78 });
  const shaft = new CylinderGeometry(4.1, 4.1, 1, 12);
  const legs = [-1, 1].map(side => {
    const left = side < 0;
    const foot = extract(left ? "Left pads" : "Right pads", left
      ? [[4184,4191],[4200,4219],[4292,4319]]
      : [[4220,4227],[4236,4283]]);
    const delta = new Vector3(side * 48, 0, -53.73);
    const stems = [-101.3, 359].map(y => {
      const stem = new Mesh(shaft, stock);
      stem.name = "Outrigger piston";
      const origin = new Vector3(side * 98.4, y, 59.6);
      stem.quaternion.setFromUnitVectors(new Vector3(0,1,0), delta.clone().normalize());
      mesh.add(stem);
      return { stem, origin };
    });
    return { foot, stems, delta };
  });
  const release = mount();
  return {
    label: "Bucket lift", seconds: 6,
    stops: [{ name: "Stowed", at: 0 }, { name: "Braced", at: .24 }, { name: "Raised", at: 1 }],
    set(t: number) {
      const extension = ease(t / .24);
      for (const { foot, stems, delta } of legs) {
        foot.position.copy(delta).multiplyScalar(extension);
        for (const { stem, origin } of stems) {
          stem.visible = extension > 0;
          stem.scale.y = delta.length() * extension;
          stem.position.copy(origin).addScaledVector(delta, extension / 2);
        }
      }
      const angle = ease((t - .24) / .76) * 14 * Math.PI / 180;
      hinge(boom, elbow, angle);
      lift(elbow, angle);
      // Counter-rotate on the tip pin. The platforms remain level.
      baskets.position.copy(tip).sub(elbow).applyAxisAngle(axis, angle).add(elbow).sub(tip);
    },
    reset() {
      release();
      for (const { stems } of legs) for (const { stem } of stems) stem.removeFromParent();
      shaft.dispose();
      stock.dispose();
    },
  };
}

export function serviceEquipment(id: string, root: Object3D) {
  const bucket = id === "stage-heavy-truck-03";
  if (!bucket && id !== "stage-garbage-truck") return;
  const mesh = root.getObjectByName(bucket ? "BigTruck002_BigTruck03_0" : "GarbageTruck01_GarbageTruck01_0");
  if (!(mesh instanceof Mesh) || Array.isArray(mesh.material) || !matches(mesh.geometry, bucket)) return;
  const rig = bucket ? utilityLift(mesh) : refuseLift(mesh);
  rig.set(0);
  return rig;
}
