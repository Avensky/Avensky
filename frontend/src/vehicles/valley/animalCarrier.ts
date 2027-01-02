import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute,
  Mesh, MeshStandardMaterial, type Object3D,
} from "three";

const carrierName = "Animal Control carrier";

// The rear parcel shelf closes off the boot. Mount a removable two-bay unit on
// the sloped rear cushion with a separate access gate at each side window.
function carrierGeometry() {
  const vertices: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const alloy = new Color(0xd1dcdf), steel = new Color(0x83969d), gasket = new Color(0x203138);
  const enamel = new Color(0xe9eee8), amber = new Color(0xffb238), teal = new Color(0x15776d);
  const cube = new BoxGeometry(), pin = new CylinderGeometry(.5, .5, 1, 8);
  // Pack all fittings into one indexed draw. Only round vertical pins are
  // used, so the normals of both axis-aligned templates survive scaling.
  function add(color: Color, x: number, y: number, z: number, w: number, h: number, d: number, shape: BufferGeometry = cube) {
    const start = vertices.length / 3;
    const a = shape.attributes.position, n = shape.attributes.normal, idx = shape.index!;
    for (let i = 0; i < a.count; i++) {
      vertices.push(x + w*a.getX(i), y + h*a.getY(i), z + d*a.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      colors.push(color.r, color.g, color.b);
    }
    for (let i = 0; i < idx.count; i++) indices.push(start + idx.getX(i));
  }

  const mid = -.594;
  // Resilient feet touch the bench at the uphill edge of each pad.
  for (const x of [-.525, 0, .525]) for (const z of [-.75, -.435]) {
    const base = .66804 + (z + .024 + .36977) * .09209;
    add(gasket, x, (.68 + base)/2, z, .086, .68-base, .048);
  }
  add(steel, 0, .692, mid, 1.278, .024, .427);
  add(gasket, 0, .708, mid, 1.25, .008, .405);
  add(enamel, 0, 1.062, mid, .014, .7, .404);
  add(steel, 0, 1.422, mid, 1.278, .02, .427);
  add(enamel, 0, 1.437, mid, 1.262, .01, .415);

  // Splash aprons and ventilated upper panels face the front and rear seats.
  for (const z of [mid-.201, mid+.201]) {
    add(enamel, 0, .857, z, 1.24, .306, .012);
    for (const y of [1.02, 1.225, 1.402]) add(steel, 0, y, z, 1.24, .02, .018);
    for (let i = -12; i <= 12; i++) {
      if (i) add(alloy, i*.049, 1.21, z, .008, .38, .008);
    }
  }

  for (const side of [-1, 1]) {
    const x = side * .629;
    for (const z of [mid-.197, mid+.197]) add(steel, x, 1.058, z, .02, .708, .032);
    // Recessed gate with rolled edges, lower kick plate and an open grille.
    add(enamel, x, .819, mid, .014, .222, .35);
    for (const z of [mid-.167, mid+.167]) add(alloy, x, 1.168, z, .018, .475, .016);
    for (const y of [.939, 1.397]) add(alloy, x, y, mid, .02, .018, .326);
    for (let i = -4; i <= 4; i++) add(alloy, x, 1.168, mid+i*.035, .011, .444, .011, pin);
    add(steel, x, 1.163, mid, .015, .012, .325);
    add(teal, x, 1.363, mid, .02, .047, .316);
    add(amber, x, 1.331, mid, .016, .008, .316);
    // Three hinge knuckles per pin, with a contrasting safety catch opposite.
    for (const y of [.83, 1.287]) {
      for (const n of [-1, 0, 1])
        add(n ? steel : alloy, side*.64, y+n*.032, mid-.177, .021, .03, .021, pin);
    }
    add(gasket, side*.642, 1.222, mid+.151, .013, .113, .065);
    add(alloy, side*.653, 1.243, mid+.174, .014, .026, .088);
    add(amber, side*.664, 1.215, mid+.146, .012, .08, .021);
    add(steel, side*.672, 1.244, mid+.146, .006, .012, .012);
  }
  cube.dispose();
  pin.dispose();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

export function mountAnimalCarrier(root: Object3D): (() => void) | undefined {
  const seat = root.getObjectByName("Interior_2");
  if (!(seat instanceof Mesh) || seat.parent?.name !== "Interior_Assembly" ||
      seat.material.name !== "Seats" || !root.getObjectByName("Valley_Paint") ||
      root.getObjectByName(carrierName)) return;
  const p = seat.geometry.attributes.position;
  if (p?.count !== 90 || seat.geometry.index?.count !== 429 ||
      !(Math.abs(p.getY(73) - .66803) < .0001 && Math.abs(p.getZ(79) + .81416) < .0001)) return;

  const carrier = new Mesh(carrierGeometry(), new MeshStandardMaterial({
    vertexColors: true, metalness: .33, roughness: .42,
  }));
  carrier.name = carrierName;
  carrier.receiveShadow = true;
  seat.add(carrier);
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    carrier.removeFromParent();
    carrier.geometry.dispose();
    carrier.material.dispose();
  };
}
