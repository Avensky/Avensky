import { Box3, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Sphere, Vector3, type Object3D } from "three";

// Both MX-5 editions use these islands. The exporter grouped the pods with
// the body, fixed mirrors and rear glass. Use the index order AFTER
// prepareTrialSurfaces separates the two lens covers from the rear pane.
// Mesh suffix, vertices, indices, right end / left start / left end (triangles),
// first left index, first right point in vehicle coordinates (metres).
const sections = [
  ["_RRpbrMatteBlack_0", 50073, 135483, 14376, 21192, 35570, 22777, -.591964, .670076, 1.636674],
  ["_RLA_Mat_Dark_Steel_v10_0", 3586, 7920, 440, 440, 880, 352, -.581908, .670644, 1.622385],
  ["_RLA_miata_halo_L_0", 6144, 6144, 1024, 1024, 2048, 3072, -.541053, .621619, 1.632500],
  ["_RLA_miata_highbeam_halo_0", 39876, 159744, 26624, 26624, 53248, 19929, -.512436, .700426, 1.622273],
  ["_RLA_miata_glass_0", 8650, 49788, 7936, 7936, 15872, 4553, -.555481, .642841, 1.643367],
  ["001_RRpbrPaintPrimary_0", 26070, 107007, 186, 20196, 20382, 14057, -.619838, .739450, 1.577836],
] as const;

function inspect(root: Object3D, section: typeof sections[number]) {
  const [suffix, count, length, right, start, end, first, x, y, z] = section;
  const mesh = root.getObjectByName("RLA_miata_headlight_R_popup" + suffix);
  if (!(mesh instanceof Mesh) || !mesh.visible || !mesh.layers.mask || "isSkinnedMesh" in mesh) return;
  const source: BufferGeometry = mesh.geometry;
  const { index, groups, attributes: { position } } = source;
  if (!index || index.count !== length || position?.count !== count || index.getX(0) !== 0 ||
      index.getX(start * 3) !== first || source.drawRange.start || source.drawRange.count < length) return;
  const glass = section === sections[4];
  const material = glass ? mesh.material[0] : mesh.material;
  if (!(material instanceof MeshStandardMaterial)) return;
  if (glass ? !material.userData.opticalCover || !mesh.material[1]?.userData.cabinWindow ||
      groups.length !== 2 || groups[0].start !== 0 || groups[0].count !== end * 3 || groups[0].materialIndex !== 0 ||
      groups[1].start !== end * 3 || groups[1].count !== 2172 || groups[1].materialIndex !== 1 : groups.length) return;
  const frame = new Matrix4();
  for (let node: Object3D = mesh; node !== root; node = node.parent!) frame.premultiply(node.matrix);
  const point = new Vector3().fromBufferAttribute(position, 0).applyMatrix4(frame);
  if (!(point.distanceTo(new Vector3(x, y, z)) < .0001)) return;
  // Reject an island which would drag any stationary bodywork into the
  // hinge. Give each moving draw its own bounds despite the shared buffers.
  const ranges = [[0, right * 3], [start * 3, end * 3]];
  const boxes: Box3[] = [];
  const visited = new Uint8Array(count);
  for (const [side, [lo, hi]] of ranges.entries()) {
    const box = new Box3(), bounds = new Box3();
    for (let i = lo; i < hi; i++) {
      const v = index.getX(i);
      if (v >= count || visited[v] && visited[v] !== side + 1) return;
      if (visited[v]) continue;
      visited[v] = side + 1;
      box.expandByPoint(point.fromBufferAttribute(position, v));
      bounds.expandByPoint(point.applyMatrix4(frame));
    }
    const { min, max } = bounds;
    if (!(min.y > .55 && max.y < .83 && min.z > 1.40 && max.z < 1.68 &&
        (side ? min.x > .35 && max.x < .65 : min.x > -.65 && max.x < -.35))) return;
    boxes.push(box);
  }
  return { mesh, source, material, glass, frame, boxes, ranges, ids: index.array };
}

// The stationary steel also contains a raised manufacturer wordmark on
// the trunk. Omit only the isolated lettering from the instance draw.
function rearMark(source: BufferGeometry, frame: Matrix4) {
  const indices = source.index!, p = source.attributes.position;
  const point = new Vector3(), box = new Box3();
  for (let i = 0; i < indices.count; i++) {
    const v = indices.getX(i);
    const letter = v >= 864 && v <= 1577;
    if (letter !== (i >= 3030 && i < 3816)) return false;
    if (letter) box.expandByPoint(point.fromBufferAttribute(p, v).applyMatrix4(frame));
  }
  return box.min.distanceTo(new Vector3(-.33727, .51803, -1.91339)) < .001 &&
    box.max.distanceTo(new Vector3(-.22820, .54067, -1.88909)) < .001;
}

export function fitMiataPopups(root: Object3D) {
  root.updateWorldMatrix(true, true);
  const parts = sections.map(section => inspect(root, section));
  if (parts.some(part => !part)) return;
  const undo: (() => void)[] = [];
  const pivots = [-1, 1].map(side => {
    const pivot = new Group();
    pivot.name = side > 0 ? "miata-headlight-left" : "miata-headlight-right";
    pivot.position.set(.49 * side, .665, 1.441);
    root.add(pivot);
    return pivot;
  });
  for (const [k, part] of parts.entries()) {
    const { mesh, source, material, frame, boxes, ranges, ids, glass } = part!;
    function piece(indices: typeof ids) {
      const geometry = new BufferGeometry();
      for (const [key, attr] of Object.entries(source.attributes)) geometry.setAttribute(key, attr);
      geometry.setIndex(new BufferAttribute(indices, 1));
      return geometry;
    }
    const [[, right], [start, end]] = ranges;
    if (right < start || end < ids.length) {
      const keep = ids.slice(right, start + ids.length - end);
      keep.set(ids.subarray(end), start - right);
      const fixed = k === 1 && rearMark(source, frame)
        ? piece(keep.copyWithin(390, 1176).subarray(0, keep.length - 786)) : piece(keep);
      if (glass) fixed.addGroup(0, keep.length, 1);
      mesh.geometry = fixed;
      undo.push(() => {
        if (mesh.geometry === fixed) mesh.geometry = source;
        fixed.dispose();
      });
    } else {
      // Leave the intact halo available to the road lamp measurement even
      // if it is rebuilt mid-wink. Only the two pivot draws reach a camera.
      const mask = mesh.layers.mask;
      mesh.layers.disableAll();
      undo.push(() => { mesh.layers.mask = mask; });
    }
    // The measured light overlay owns all emission. The donor's coloured
    // halo would otherwise stay lit while the lid closes.
    const finish = k === 0 || k === 2 ? material.clone() : material;
    if (finish !== material) {
      finish.vertexColors = false;
      finish.color.setHex(k === 0 ? 0x181c21 : 0xc5c7c8);
      finish.roughness = k === 0 ? .46 : .26;
      finish.metalness = k === 0 ? .12 : .38;
      finish.emissiveIntensity = 0;
      if (k === 2) finish.map = finish.emissiveMap = null;
      undo.push(() => finish.dispose());
    }
    for (const [side, pivot] of pivots.entries()) {
      const [lo, hi] = ranges[side];
      const draw = piece(ids.subarray(lo, hi));
      draw.boundingBox = boxes[side];
      draw.boundingSphere = boxes[side].getBoundingSphere(new Sphere());
      const pod = new Mesh(draw, finish);
      pod.name = mesh.name + "-pod-" + side;
      pod.castShadow = mesh.castShadow;
      pod.receiveShadow = mesh.receiveShadow;
      pod.renderOrder = mesh.renderOrder;
      pod.matrix.makeTranslation(-pivot.position.x, -pivot.position.y, -pivot.position.z).multiply(frame);
      pod.matrixAutoUpdate = false;
      pivot.add(pod);
      undo.push(() => draw.dispose());
    }
  }
  const angle = (lift: number) => .973 * (1 - Math.min(1, Math.max(0, lift)));
  return {
    set(left: number, right: number) {
      pivots[1].rotation.x = angle(left);
      pivots[0].rotation.x = angle(right);
    },
    dispose() {
      for (const pivot of pivots) pivot.removeFromParent();
      for (const release of undo.splice(0)) release();
    },
  };
}
