import {
  BufferGeometry, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter,
  Matrix3, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3, type Object3D,
} from "three";

const ink = 0x101b32, ivory = 0xfffae5, blue = 0x00cfc9, gold = 0xffb731;
type Point = [number, number];
const stripe = (color: number, ...points: Point[]) => ({color, points});

// The stripes point toward the nose on both sides. Only the door number
// uses the observer's right, so it stays legible from either curb.
function sideArt(side: number) {
  const number = (color: number, ...xy: Point[]) =>
    stripe(color, ...xy.map(([x,y]): Point => [.31 - side*(x+.18*y), .67+y]));
  return [
    stripe(ink, [-1.86,1.07], [-.36,.47], [.88,.43], [-.46,.76]),
    stripe(blue, [-1.79,1.04], [-.48,.55], [.65,.48], [-.48,.74]),
    stripe(ivory, [-1.57,.95], [-.43,.5], [-.45,.55]),
    stripe(ivory, [-.45,.55], [-.43,.5], [.36,.47]),
    stripe(gold, [-1.36,.8], [-.48,.43], [-.52,.47]),
    stripe(gold, [-.52,.47], [-.48,.43], [.83,.41]),
    stripe(gold, [-1.36,1.04], [-.63,.82], [-.34,.78], [-.77,.92]),
    stripe(blue, [.46,.54], [.88,.58], [1.53,.95], [1.23,.9]),
    stripe(ivory, [.55,.5], [.84,.51], [1.1,.69]),
    stripe(gold, [.42,.76], [.75,.7], [1.21,.95]),
    // Leave the small raised fender badge on a patch of the owner's paint.
    stripe(0, [.88,.658], [.904,.724], [1.132,.724], [1.108,.658]),
    number(ivory, [-.29,-.22], [.25,-.22], [.29,-.18], [.29,.22], [-.25,.22], [-.29,.18]),
    number(ink, [-.274,-.204], [.244,-.204], [.274,-.174], [.274,.204], [-.244,.204], [-.274,.174]),
    number(blue, [-.274,-.204], [.244,-.204], [.274,-.174], [-.274,-.174]),
    number(ivory, [-.218,-.095], [-.175,-.14], [-.065,-.14], [-.022,-.095],
      [-.022,.105], [-.065,.15], [-.175,.15], [-.218,.105]),
    number(ink, [-.15,-.075], [-.09,-.075], [-.09,.085], [-.15,.085]),
    number(gold, [.015,.15], [.22,.15], [.22,.085], [.015,.085]),
    number(gold, [.22,.085], [.135,-.14], [.052,-.14], [.14,.085]),
  ];
}

// Hood coordinates are x and z. Keep the center intake and the pod
// mounting area forward of the A clear.
const hood = [
  stripe(ink, [-.21,1.47], [-.044,1.16], [.044,1.16], [.21,1.47]),
  stripe(ivory, [-.18,1.455], [-.027,1.18], [.018,1.18], [-.105,1.455]),
  stripe(blue, [.018,1.18], [.18,1.455], [.098,1.455], [-.012,1.25]),
  stripe(gold, [-.06,1.38], [.053,1.38], [.083,1.43], [-.09,1.43]),
  ...[-1,1].flatMap(s => [
    stripe(blue, [.24*s,1.45], [.5*s,1.17], [.66*s,1.17], [.48*s,1.39]),
    stripe(gold, [.38*s,1.47], [.68*s,1.22], [.59*s,1.44]),
  ]),
];
// One small atlas for the two sides and bonnet. Scan each convex polygon
// into the same pixels in paint order, with no font, file or canvas load.
const designs = [sideArt(-1), sideArt(1), hood];
const width = 1024, height = 512, scale = 240;
const column = (u: number) => width/2 + u*scale;
const row = (part: number, v: number) => part*200 + (v - (part === 2 ? 1.1 : .32))*scale;

function print() {
  const pixels = new Uint8Array(width*height*4);
  designs.forEach((shapes,part) => {
    for (const {points,color} of shapes) {
      const poly = points.map(([u,v]) => [column(u), row(part,v)]);
      const rows = poly.map(p => p[1]), last = Math.max(...rows);
      for (let j = Math.ceil(Math.min(...rows)-.5); j+.5 < last; j++) {
        const y = j+.5;
        let left = width, right = 0;
        let [a,b] = poly[poly.length-1];
        for (const [u,v] of poly) {
          if ((b <= y) !== (v <= y)) {
            const x = a + (y-b)*(u-a)/(v-b);
            left = Math.min(left,x);
            right = Math.max(right,x);
          }
          a = u;
          b = v;
        }
        for (let i = Math.ceil(left-.5); i+.5 < right; ++i) {
          const k = (j*width+i)*4;
          pixels[k] = color >> 16;
          pixels[k+1] = color >> 8;
          pixels[k+2] = color;
          pixels[k+3] = color ? 255 : 0;
        }
      }
    }
  });
  return pixels;
}

// Keep the design pixels independent of the source car. Each instance
// owns its texture and projection, with no change to the player's paint.
let artwork: Uint8Array | undefined;
export function mountRallyGraphics(root: Object3D) {
  root.updateWorldMatrix(true,true);
  const inverse = root.matrixWorld.clone().invert();
  const positions: number[] = [], normals: number[] = [], uv: number[] = [], indices: number[] = [];
  const parts = ["Front_Doors", "Back_Doors", "Back_Roof", "FrontSide", "Plane090"];
  const covered = new Set<number>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), edge = new Vector3();
  for (const name of parts) {
    const panel = root.getObjectByName(name);
    if (!(panel instanceof Mesh) || panel.material.name !== "Car Paint") return;
    const { index, attributes: {position,normal} } = panel.geometry;
    if (!index || !position || !normal) return;
    const top = name === "Plane090";
    const local = inverse.clone().multiply(panel.matrixWorld), basis = new Matrix3().getNormalMatrix(local);
    const used = new Int32Array(position.count).fill(-1);
    function project(i: number, p: Vector3, part: number) {
      if (used[i] < 0) {
        used[i] = positions.length/3;
        positions.push(p.x,p.y,p.z);
        n.fromBufferAttribute(normal,i).applyNormalMatrix(basis);
        normals.push(n.x,n.y,n.z);
        uv.push(column(top ? p.x : p.z)/width, row(part,top ? p.z : p.y)/height);
      }
      indices.push(used[i]);
    }
    // Project only outward-facing paint triangles into their own strip.
    // The seams, glass, reverse faces and other materials stay untouched.
    for (let i=0; i<index.count; i+=3) {
      const ia = index.getX(i), ib = index.getX(i+1), ic = index.getX(i+2);
      a.fromBufferAttribute(position,ia).applyMatrix4(local);
      b.fromBufferAttribute(position,ib).applyMatrix4(local);
      c.fromBufferAttribute(position,ic).applyMatrix4(local);
      const part = top ? 2 : a.x < 0 ? 0 : 1;
      if (top ? Math.min(a.z,b.z,c.z) > 1.47 || Math.max(a.z,b.z,c.z) < 1.16 :
        Math.abs(a.x) < .75 || Math.min(a.y,b.y,c.y) > 1.07 || Math.max(a.y,b.y,c.y) < .4) continue;
      n.subVectors(b,a).cross(edge.subVectors(c,a)).normalize();
      if (top ? n.y < .7 : n.x*Math.sign(a.x) < .6) continue;
      covered.add(part);
      project(ia,a,part);
      project(ib,b,part);
      project(ic,c,part);
    }
  }
  if (covered.size !== designs.length) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions,3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals,3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  const map = new DataTexture(artwork ??= print(),width,height);
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const film = new MeshStandardMaterial({
    map, alphaTest:.45, roughness:.33, metalness:.15, depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2,
  });
  const graphics = new Mesh(geometry,film);
  graphics.name = "Avensky Rally 07";
  graphics.renderOrder = 1;
  root.add(graphics);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    graphics.removeFromParent();
    geometry.dispose();
    map.dispose();
    film.dispose();
  };
}
