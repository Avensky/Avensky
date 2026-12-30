import {
  BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, Ray, ShapeUtils,
  Vector2, Vector3, type Object3D,
} from "three";

// Solid signwriting in a 100-unit square, with cutouts for the counters.
// No font loading, raster atlas or thin overlapping strokes at a distance.
const glyphs: Record<string, number[][]> = {
  A: [[0,0, 17,50, 33,100, 67,100, 83,50, 100,0, 71,0, 66,17, 34,17, 29,0], [40,38, 50,74, 60,38]],
  V: [[0,100, 29,100, 39,63, 50,26, 61,63, 71,100, 100,100, 83,50, 67,0, 33,0, 17,50]],
  E: [[0,0, 0,100, 96,100, 96,78, 27,78, 27,61, 87,61, 87,40, 27,40, 27,22, 96,22, 96,0]],
  N: [[0,0, 0,100, 28,100, 74,42, 74,100, 100,100, 100,0, 73,0, 26,58, 26,0]],
  S: [[0,0, 0,22, 70,22, 70,38, 15,38, 0,53, 0,85, 15,100, 96,100, 96,78,
    27,78, 27,62, 82,62, 97,47, 97,15, 82,0]],
  K: [[0,0, 0,100, 27,100, 27,63, 39,63, 70,100, 102,100, 61,52, 104,0, 70,0, 39,39, 27,39, 27,0]],
  Y: [[0,100, 31,100, 52,64, 74,100, 104,100, 66,40, 66,0, 38,0, 38,40]],
  R: [[0,0, 0,100, 82,100, 98,84, 98,49, 82,34, 104,0, 72,0, 52,33, 27,33, 27,0],
    [27,56, 71,56, 71,77, 27,77]],
  C: [[16,0, 0,16, 0,84, 16,100, 96,100, 96,77, 27,77, 27,23, 96,23, 96,0]],
  O: [[16,0, 0,16, 0,84, 16,100, 84,100, 100,84, 100,16, 84,0], [27,23, 73,23, 73,77, 27,77]],
};

// Work in cab-local space. Project onto just the outward-facing door
// triangles so both signs follow the curved skin even when the truck turns.
function doorProjector(body: BufferGeometry) {
  const p = body.attributes.position, n = body.attributes.normal, index = body.index!;
  const left: Vector3[][] = [], right: Vector3[][] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    if (Math.abs(p.getX(a)) < .94 || p.getY(a) < .7 || p.getY(a) > 1.3 || Math.abs(n.getX(a)) < .9 ||
        p.getZ(a) < -.1 || p.getZ(a) > 1.3) continue;
    const face = [a, index.getX(i+1), index.getX(i+2)].map(j => new Vector3().fromBufferAttribute(p, j));
    if (face.some(v => v.y > .84) && face.some(v => v.y < 1.12)) (p.getX(a) > 0 ? right : left).push(face);
  }
  const ray = new Ray(), hit = new Vector3();
  return (side: number, y: number, z: number) => {
    ray.origin.set(side * 1.1, y, z);
    ray.direction.set(-side, 0, 0);
    for (const [a,b,c] of side > 0 ? right : left) {
      if (ray.intersectTriangle(a,b,c,true,hit)) return hit.x;
    }
  };
}

function layer() {
  const points: number[] = [], indices: number[] = [], stripeNormals: number[] = [];
  function geometry() {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(points, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    g.attributes.normal.array.set(stripeNormals);
    return g;
  }
  return { points, indices, stripeNormals, geometry };
}

export function fitTrxLivery(cab: Object3D, body: BufferGeometry) {
  const sign = cab.getObjectByName("RAM09_Livery");
  if (sign?.parent !== cab || sign.children.length !== 2) return;
  const [white, gold] = sign.children;
  if (!(white instanceof Mesh && gold instanceof Mesh) ||
      white.material.name !== "R09 | Ceramic white" || gold.material.name !== "R09 | Safety gold") return;
  const project = doorProjector(body), shade = layer(), name = layer(), service = layer();
  for (const [mesh, ink, count, word, width, height, baseline, spacing, offset] of [
    [white, name, 808, "AVENSKY", .942, .146, .966, 113, .012],
    [gold, service, 904, "RECOVERY", .880, .073, .858, 159, .007],
  ] as const) {
    const g = mesh.geometry, p = g.attributes.position, n = g.attributes.normal;
    if (p?.count !== count || n?.count !== count || g.index?.count !== count * 1.5 || g.groups.length) return;
    // Each source draw also carries 70 pairs of lower pinstripe quads.
    for (let i = 0; i < count; i += 4) {
      if (p.getY(i) > .8) continue;
      const start = ink.points.length / 3;
      for (let j = i; j < i+4; j++) {
        ink.points.push(p.getX(j), p.getY(j), p.getZ(j));
        ink.stripeNormals.push(n.getX(j), n.getY(j), n.getZ(j));
      }
      ink.indices.push(start, start+1, start+2, start, start+2, start+3);
    }
    if (ink.points.length !== 560 * 3) return;
    const span = spacing * (word.length-1) + 124;
    for (const [i, char] of [...word].entries()) {
      const contours = glyphs[char].map(path => {
        const shape = [];
        for (let j = 0; j < path.length; j += 2) shape.push(new Vector2(path[j],path[j+1]));
        return shape;
      });
      const faces = ShapeUtils.triangulateShape(contours[0], contours.slice(1));
      for (const side of [-1,1]) for (const target of [ink,shade]) {
        const start = target.points.length / 3, shift = target === shade ? offset : 0;
        for (const v of contours.flat()) {
          const u = (spacing*i + v.x + .2*v.y) / span;
          const y = baseline + height*v.y/100 - shift;
          const z = .585 - side * ((u-.5)*width + shift);
          const x = project(side, y, z);
          if (x === undefined) return;
          // The taller top line crosses the shoulder of the door. Allow
          // an extra half millimetre there to keep the drop shadow clear.
          const depth = (shift ? .0014 : .0033) + (ink === name ? .0005 : 0);
          target.points.push(x + side * depth, y, z);
        }
        for (const [a,b,c] of faces) target.indices.push(start+a, start+b, start+c);
      }
    }
  }
  const oldWhite = white.geometry, oldGold = gold.geometry;
  const ceramic = name.geometry(), safety = service.geometry();
  const shadow = new Mesh(shade.geometry(), new MeshStandardMaterial({ color: 0x221c23, roughness: .84 }));
  shadow.name = "TRX lettering shadow";
  white.geometry = ceramic;
  gold.geometry = safety;
  sign.add(shadow);
  return () => {
    sign.remove(shadow);
    if (white.geometry === ceramic) white.geometry = oldWhite;
    if (gold.geometry === safety) gold.geometry = oldGold;
    ceramic.dispose();
    safety.dispose();
    shadow.geometry.dispose();
    shadow.material.dispose();
  };
}
