import type { Vec3 } from "../roadKit/roadKitCore.ts";
import type { ModelAsset } from "./modelCatalog.ts";

type Surface = ModelAsset["colliders"][number];

export const linedTunnel = (id: string) =>
  /^wb-bridgeset-roadtunnel(?:entrance|-30m|-15m(?:-tunnelexit)?)$/.test(id);

function quad(mesh: Surface, a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
  const i = mesh.vertices.length;
  mesh.vertices.push(a,b,c,d);
  mesh.indices.push([i,i+1,i+2],[i,i+2,i+3]);
}

// The collision ribbon occupies only the two lanes. The installed lining
// extends over sidewalks on both sides. A visual LOD needs that same socket
// width at the join or a driver can see the sky under the hillside.
export function tunnelProxyColliders(asset: ModelAsset): Surface[] {
  const {width, points} = asset.paths![0];
  const center = points[0][0], halfRoad = width/2;
  // The escape gallery projects from the left side only. Measure the common
  // bore from the right-hand outer face. Its inner wall sits 1.4 m inboard.
  const outer = asset.bounds.max[0] - center, wall = outer - 1.4;
  const surfaces = asset.colliders.map(surface => ({
    ...surface,
    indices: [...surface.indices],
    vertices: surface.vertices.map(([x,y,z]):Vec3 => [
      Math.abs(Math.abs(x-center)-halfRoad)<.001 ? center+Math.sign(x-center)*wall : x, y, z,
    ]),
  }));
  const walls = surfaces.find(surface=>surface.role==="walls")!;
  const roof = surfaces.find(surface=>surface.role==="roof")!;
  const floor = surfaces.find(surface=>surface.role==="floor")!;
  // Mark the edge of the supported driving lane. The sidewalk is visible
  // across the full shoulder and follows the grade at each measured station.
  for (let i=1; i<points.length; i++) {
    const [,y0,z0] = points[i-1], [,y1,z1] = points[i];
    for (const side of [-1,1]) {
      const curb = center + side*halfRoad, shoulder = center + side*wall;
      quad(walls,[curb,y0,z0],[curb,y1,z1],[curb,y1+.16,z1],[curb,y0+.16,z0]);
      quad(walls,[curb,y0+.16,z0],[curb,y1+.16,z1],[shoulder,y1+.16,z1],[shoulder,y0+.16,z0]);
    }
  }
  const roofStart = Math.min(...roof.vertices.map(p=>p[2]));
  const ceiling = roof.vertices[0][1];
  for (const [,y,z] of [points[0],points.at(-1)!]) {
    // Leave the uphill mouth open. Only covered sockets meet a full lining.
    if (z<roofStart-.01) continue;
    for (const side of [-1,1]) {
      const x = center+side*wall, edge = center+side*outer;
      quad(walls,[x,y-.6,z],[edge,y-.6,z],[edge,asset.bounds.max[1],z],[x,asset.bounds.max[1],z]);
    }
    quad(roof,[center-wall,ceiling,z],[center+wall,ceiling,z],
      [center+wall,asset.bounds.max[1],z],[center-wall,asset.bounds.max[1],z]);
  }
  if (asset.id.endsWith("-tunnelexit")) {
    // Keep the two-metre side opening recessed even at low detail. Close the
    // back of the gallery so this intentional opening does not expose the sky.
    const [,y,z0] = points[1], z1 = points[2][2];
    const left = center-wall, back = asset.bounds.min[0];
    for (const z of [z0,z1])
      quad(walls,[left,y,z],[back,y,z],[back,ceiling,z],[left,ceiling,z]);
    quad(walls,[back,y,z0],[back,y,z1],[back,ceiling,z1],[back,ceiling,z0]);
    quad(floor,[left,y,z0],[left,y,z1],[back,y,z1],[back,y,z0]);
    quad(roof,[left,ceiling,z0],[left,ceiling,z1],[back,ceiling,z1],[back,ceiling,z0]);
  }
  return surfaces;
}
