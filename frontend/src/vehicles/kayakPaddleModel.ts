import { Box3, Group, Mesh, Vector3, type BufferGeometry, type Object3D } from "three";

/** Free the authored wooden paddles from the display pose on an owned helm-model clone.
 * Both tandem paddles share two indexed meshes. The gap between the disconnected
 * sets of blades is at x=.435 m in normalized keel space. Hull and seat meshes stay intact. */
export function prepareKayakPaddles(root: Object3D, vehicleId: string) {
  const tandem = vehicleId === "stage-marina-tandem-wood-kayak";
  const paddles: Group[] = [], owned: BufferGeometry[] = [];
  const nodes: Mesh[] = [];
  const dispose = () => { nodes.forEach(mesh => { mesh.visible = true; }); owned.forEach(geometry => geometry.dispose()); };
  if (!tandem && vehicleId !== "stage-marina-solo-wood-kayak") return { paddles, dispose };
  const names = tandem ? ["arch48_019_obj_03", "arch48_019_obj_04"] : ["arch48_020_obj_02", "arch48_020_obj_03"];
  root.traverse(object => { if (object instanceof Mesh && names.includes(object.name)) nodes.push(object); });
  if (nodes.length !== 2) return { paddles, dispose };
  root.updateWorldMatrix(true, true);
  const inverseRoot = root.matrixWorld.clone().invert();
  for (let seat = 0; seat < (tandem ? 2 : 1); seat++) {
    const paddle = new Group(), bounds = new Box3();
    paddle.name = "wood-kayak-paddle-" + seat;
    for (const mesh of nodes) {
      const geometry = mesh.geometry.clone().applyMatrix4(inverseRoot.clone().multiply(mesh.matrixWorld));
      const positions = geometry.getAttribute("position"), indices: number[] = [], point = new Vector3();
      const index = geometry.index;
      for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
        const first = index?.getX(i) ?? i;
        if (tandem && (positions.getX(first) < .435) !== (seat === 0)) continue;
        for (let k = 0; k < 3; k++) {
          const vertex = index?.getX(i + k) ?? i + k;
          indices.push(vertex);
          bounds.expandByPoint(point.fromBufferAttribute(positions, vertex));
        }
      }
      geometry.setIndex(indices);
      const part = new Mesh(geometry, mesh.material);
      // The source shaft node has negative determinant. Baking it into vertices
      // removes Three's automatic winding reversal on the original draw call.
      if (mesh.matrixWorld.determinant() * inverseRoot.determinant() < 0) {
        for (let i = 0; i < indices.length; i += 3) [indices[i+1], indices[i+2]] = [indices[i+2], indices[i+1]];
        geometry.setIndex(indices);
      }
      part.castShadow = true; paddle.add(part); owned.push(geometry);
    }
    const center = bounds.getCenter(new Vector3());
    for (const part of paddle.children) {
      const geometry = (part as Mesh).geometry;
      geometry.translate(-center.x, -center.y, -center.z).rotateY(Math.PI / 2);
      geometry.computeBoundingSphere();
    }
    paddle.visible = false;
    paddles.push(paddle);
  }
  nodes.forEach(mesh => { mesh.visible = false; });
  return { paddles, dispose };
}
