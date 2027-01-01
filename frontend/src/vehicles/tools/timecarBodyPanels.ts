import { Vector3, type BufferGeometry } from "three";

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// Long triangles carry the hard folds at the beltline into the middle of
// each sheet. Give the doors and the fixed panels one shallow crown, then
// roll it gently around the wheel openings in the fitted steel's local frame.
function dressSteelNormals(geometry: BufferGeometry) {
  const { position, normal } = geometry.attributes;
  const source = new Vector3(), crown = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const side = Math.sign(x), height = y + .107;
    source.fromBufferAttribute(normal, i);

    // Carry the roof rail's roll over both gullwing windows. Its corners
    // share vertices with the window returns and the narrow rear seam.
    if (y > .33 && Math.abs(x) > .55 && z > -.91 && z < .24 &&
        side * source.x > .22 && source.y > .5 && Math.abs(source.z) < .26) {
      crown.set(side, .80 + 4.8 * Math.max(0, y - .38), .035 * z).normalize();
      normal.setXYZ(i, crown.x, crown.y, crown.z);
      continue;
    }

    if (Math.abs(x) < .737 || y <= -.36) continue;
    crown.set(side, 1.58 * height, .042 * z);
    // The upper fender runs into the moving door below the mirror.
    // End the side crown at the hood crease, before the top-facing strip.
    if (y > .065 && y < .14 && z > .40 && z < 1.45 && Math.abs(x) > .78 &&
        side * source.x > .60 && Math.abs(source.z) < .20) {
      crown.normalize();
      normal.setXYZ(i, crown.x, crown.y, crown.z);
      continue;
    }

    if (y >= .13) continue;
    let weight;
    if (z > -.75 && z < .78) {
      // Keep the gullwing treatment and the folded latch returns.
      if (Math.abs(x) < .78) continue;
      const depth = Math.abs(x) - (.893 - .021 * z * z - height * height);
      crown.normalize();
      weight = smooth(-.025, -.012, depth) * smooth(-.36, -.31, y) *
        (1 - smooth(.07, .13, y)) * smooth(-.75, -.61, z) *
        smooth(.45, .76, source.dot(crown));
    } else {
      const rear = z < 0;
      const dy = y + (rear ? .336 : .360), dz = z - (rear ? -1.161 : 1.271);
      const r = Math.hypot(dy, dz), lip = rear ? .392 : .336;
      // The outer edges share normals with the underside. The front
      // wheel lip tapers towards the nose, unlike the wider rear lip.
      const outerCrest = r <= lip && (rear
        ? y > -.04 && Math.abs(x) > .883
        : y > -.21 && Math.abs(x) > .878 + .07 * y - .055 * dz);
      // Behind the rear wheel the visible lip rolls into the skirt.
      // Keep the recessed and underside faces of the fold intact.
      const rearSkirt = z < -1.39 && z > -1.70 && y < -.04 && side * source.x > .70;
      if (!outerCrest && !rearSkirt && (r <= lip || side * source.x < .55 || Math.abs(source.z) >= .60)) continue;

      // Ease each flare into the broad sheet across the top of the arch.
      // Follow the turn towards the window without blending the folded
      // normals back into the middle of the highlight.
      const strength = .060 - .032 * (rear ? smooth(-.04, .02, y) : smooth(-.18, -.05, y));
      const roll = strength * (1 - smooth(lip, lip + .14, r)) / r;
      crown.y += roll * dy;
      if (rear) {
        crown.y += .076 * smooth(.055, .18, y);
      } else if (z > 1.45) {
        // The hood falls towards the lamps. Follow that slope only at
        // the upper edge, so the reflection stays parallel to the fold.
        crown.y += .16 * (z - 1.45) * smooth(-.03, .006, y);
      }
      crown.z += roll * dz;
      crown.normalize();
      weight = rearSkirt ? 1 : smooth(-.31, -.24, y) * (rear ? 1 : 1 - smooth(.07, .13, y));
    }
    if (!weight) continue;
    source.lerp(crown, weight).normalize();
    normal.setXYZ(i, source.x, source.y, source.z);
  }
  normal.needsUpdate = true;
}

/**
 * Dress the original steel skin, before either gullwing is extracted.
 * Coordinates are in the pinned full-detail export's local metres (+Z front).
 * Keep the index partition, sill, hardware, roof and wheel opening geometry.
 */
export function repairTimecarBodyPanels(geometry: BufferGeometry) {
  const p = geometry.attributes.position;
  if (!p || p.count !== 2019 || geometry.index?.count !== 8775 ||
      geometry.hasAttribute("uv") || p.itemSize !== 3) return false;
  // Door extraction depends on exact vertex anchors. Refuse another revision
  // even if its vertex and triangle counts happen to match.
  for (const [i, x, y, z] of [
    [0, .8410688, -.1462073, -.4511356],
    [797, -.1646067, .4734937, -.0602725],
    [685, .8778505, -.0135140, 1.2720149],
    [770, .8713322, -.0344656, 1.2512960],
    [1517, .8999661, -.0579779, -.0293107],
  ]) {
    if (Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z) > .0004) return false;
  }
  for (let i = 0; i < p.count; i++) {
    const originalX = p.getX(i), x = Math.abs(originalX), y = p.getY(i), z = p.getZ(i);
    // A sharp ridge (~20 mm section change) runs between the upper and lower
    // door sheets. Compress only the protruding metal into a gently crowned
    // section; keep some original depth so thin folded door edges don't collapse.
    // Taper before the rear arch, sill, glazing, and front opening.
    const d = y + .145;
    const target = .893 - .021 * z * z + .06 * d - 1.5 * d * d;
    const doorWeight = smooth(-.75, -.55, z) * (1 - smooth(.72, .99, z)) *
      smooth(-.145, -.113, y) * (1 - smooth(-.018, .034, y));
    const door = clamp(x - target, 0, .022) * .8 * doorWeight;

    // The original front opening is already close to circular. Retain its
    // lip (r <= .336) exactly, and blend the irregular upper outer shoulder
    // to a rounder ring, with a continuous radial falloff into the fender.
    const dy = y + .360, dz = z - 1.271, r = Math.hypot(dy, dz);
    const archWeight = smooth(.336, .344, r) * (1 - smooth(.405, .439, r)) *
      smooth(-.254, -.175, y) * smooth(.91, .99, z) * (1 - smooth(1.56, 1.65, z)) *
      smooth(.755, .815, x);
    const peak = .879 - .072 * dz - .12 * dz * dz;
    const shoulder = peak - .052 * smooth(.336, .405, r);
    const arch = clamp(shoulder - x, -.016, .016) * .72 * archWeight;
    const ring = smooth(.337, .344, r) * (1 - smooth(.357, .370, r)) * archWeight;
    const radial = (.350 - r) * .45 * ring;
    if (door || arch || radial) {
      p.setXYZ(i, originalX + Math.sign(originalX) * (arch - door),
        y + dy / Math.max(r, 1e-9) * radial, z + dz / Math.max(r, 1e-9) * radial);
    }
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  dressSteelNormals(geometry);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return true;
}

// Correct the painted faces without rolling the normals from the lamp
// recesses or the edges of the rubber strip across broad panels.
export function dressTimecarBumpers(geometry: BufferGeometry) {
  const { position, normal } = geometry.attributes;
  const face = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const side = Math.sign(x), width = Math.abs(x);
    const outward = side * normal.getX(i), nz = normal.getZ(i);
    if (z > 1.90 && z < 2.05 && width > .72 && y > -.122 && y < .012 && outward > .65 && nz > 0) {
      // The two cheeks beside the headlamps.
      face.set(side, .30 + 1.40 * (y + .11), .16 + 1.85 * (z - 1.91));
    } else if (z < -1.87 && z > -2.025 && width > .65 && y > -.05 && y < .225 &&
               outward > .57 && nz > -.75 && nz < .1) {
      // Rear corners narrow towards the top of the tail lamps.
      face.set(side, .264 + 1.72 * y, -.09 + 2.15 * (z + 1.88) - .4 * y);
    } else if (z < -1.87 && z > -2 && width > .74 && y < -.15 && outward > .80 && nz < 0) {
      face.set(side, -.295 + 1.4 * (y + .20), -.14 + .65 * (z + 1.88));
    } else if (z < -2.017 && width < .76 && y > -.046 && y < .012 && nz < -.70) {
      // Rear-facing bands above and below the rubber have opposite slopes.
      face.set(.09 * x, .42 + 3 * (y + .022), -1);
    } else if (z < -2.018 && width < .72 && y > -.214 && y < -.184 && nz < -.60) {
      face.set(.09 * x, -.31 + 1.6 * (y + .20), -1);
    } else continue;
    face.normalize();
    normal.setXYZ(i, face.x, face.y, face.z);
  }
  normal.needsUpdate = true;
}
