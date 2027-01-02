import { Box3, BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";

const pandem = "review-gr86-zn8-pandem-v1";
export function isGr86(id: string) {
  return id === pandem || id === "review-gr86-zn8-xeno-rz" || id === "review-gr86-zn8-xeno-wide";
}

// Both Xenos have the same lenses. The Pandem body sits lower, reverses
// the order of the two signal chambers and puts the high stop in red glass.
type Slot = [material: string, vertices: number, indices: number];
function pane(root: Object3D, [name, vertices, indices]: Slot) {
  const found: Mesh[] = [];
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof SkinnedMesh || mesh instanceof InstancedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible || mesh.material.name !== name) return;
    const g = mesh.geometry;
    if (g.attributes.position?.itemSize === 3 && g.attributes.position.count === vertices &&
        g.index?.count === indices && !g.drawRange.start && g.drawRange.count >= indices) found.push(mesh);
  });
  if (found.length === 1) return found[0];
}

export function measureGr86Lamps(id: string, root: Object3D) {
  if (!isGr86(id)) return;
  const low = id === pandem;
  const clear = pane(root, low ? ["light_glass", 399, 1608] : ["Light_Glasss", 1218, 5418]);
  const red = pane(root, low ? ["red_glass", 460, 2196] : ["red_glass", 370, 1716]);
  if (!clear || !red) return;
  root.updateWorldMatrix(true, true);
  const local = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  const positions: number[] = [], roles: number[] = [], indices: number[] = [];
  const point = new Vector3(), bounds = new Box3(), matrix = new Matrix4();

  // Confirm every selected island separately in the normalized car frame.
  // Extents are in mm, in positive-X coordinates for either side.
  function island(mesh: Mesh, start: number, triangles: number, role: number, side: number, mm: number[]) {
    const g = mesh.geometry, index = g.index!, used = new Map<number, number>();
    matrix.multiplyMatrices(local, mesh.matrixWorld);
    bounds.makeEmpty();
    for (let j = start * 3; j < (start + triangles) * 3; j++) {
      const v = index.getX(j);
      if (!used.has(v)) {
        point.fromBufferAttribute(g.attributes.position, v).applyMatrix4(matrix);
        used.set(v, roles.length);
        positions.push(point.x, point.y, point.z);
        roles.push(role);
        point.x *= side;
        bounds.expandByPoint(point);
      }
      indices.push(used.get(v)!);
    }
    const actual = [...bounds.min.toArray(), ...bounds.max.toArray()];
    return actual.every((x, i) => Math.abs(1000 * x - mm[i]) < 1);
  }
  // The C-shaped red guides wrap the clear amber cells. Exclude the side
  // reflectors, the extra Xeno inner lenses and the low central fog light.
  for (const side of [1, -1]) {
    const first = side > 0;
    if (!island(red, first ? 0 : 223, 223, 4, side,
          low ? [420,672,-1983,715,805,-1774] : [420,698,-1985,715,830,-1777]) ||
        !island(clear, (low ? 94 : 162) + (first ? 0 : 109), 109, 1, side,
          low ? [458,517,1569,766,691,1971] : [458,553,1567,766,727,1969]) ||
        !island(clear, (low ? 0 : 68) + (first ? 47 : 0), 47, 11, side,
          low ? [71,217,-2097,224,301,-2063] : [71,242,-2097,224,326,-2064]) ||
        !island(clear, (low ? 312 : 380) + (low === first ? 0 : 54), 54, first ? 6 : 7, side,
          low ? [455,726,-1937,622,773,-1838] : [455,752,-1939,622,798,-1840])) return;
  }
  if (!island(low ? red : clear, low ? 572 : 1646, 160, 5, 1,
    low ? [-123,880,-2035,123,896,-2016] : [-123,905,-2037,123,922,-2018])) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("lensRole", new BufferAttribute(new Uint8Array(roles), 1));
  geometry.setIndex(indices);
  geometry.userData.reverseLamps = true;
  geometry.userData.moldedLenses = true;
  return { geometry, headlights: 218, brakes: 606 };
}

// Each release stacks a baked light map and a reflector on exactly the
// same faces. While the live lights own this rig, draw the reflector once.
// Never change shared geometry, material state or another car's clone.
export function hideGr86LightMap(id: string, root: Object3D) {
  if (!isGr86(id)) return;
  const low = id === pandem;
  const map = pane(root, low ? ["emiss:Toyota_GR86TNR3_2023LightEmissiveD_Material1", 17068, 58200] :
    ["emiss:Toyota_GR86TNR1_2023LightEmissiveB_Material1", 17592, 59838]);
  const reflector = pane(root, low ? ["PANDEM:Toyota_GR86TNR3_2023LightD_Material1", 17068, 58200] :
    ["GT86_1:Toyota_GR86TNR1_2023LightB_Material1", 17592, 59838]);
  if (!map || !reflector || !map.matrixWorld.equals(reflector.matrixWorld)) return;
  const a = map.geometry, b = reflector.geometry;
  if (!a.index!.array.every((v, i) => v === b.index!.getX(i))) return;
  const p = a.attributes.position, q = b.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getX(i) !== q.getX(i) || p.getY(i) !== q.getY(i) || p.getZ(i) !== q.getZ(i)) return;
  }
  map.visible = false;
  return () => { map.visible = true; };
}
