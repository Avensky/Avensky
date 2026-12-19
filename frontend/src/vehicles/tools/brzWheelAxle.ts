import { Matrix3, Vector3, type Mesh } from "three";

/** The FR-S/BRZ export bakes camber into the vertices. The flat faces of the
 * brake rotor give the axle without depending on the exported mesh pivot. */
export function brzWheelAxle(disc?: Mesh) {
  const axle = new Vector3(1, 0, 0);
  if (!disc) return axle;
  const { index } = disc.geometry, points = disc.geometry.getAttribute("position");
  if (!points) return axle;

  const a = new Vector3(), b = new Vector3(), c = new Vector3(), sum = new Vector3();
  const count = index?.count ?? points.count;
  // First locate the broad rotor faces near local X. Refit within half a
  // degree of that estimate to reject the bevels that bias the initial fit.
  const thresholds = [.998, Math.cos(Math.PI / 360)];
  for (const [pass, threshold] of thresholds.entries()) {
    sum.set(0, 0, 0);
    for (let i = 0; i + 2 < count; i += 3) {
      a.fromBufferAttribute(points, index ? index.getX(i) : i);
      b.fromBufferAttribute(points, index ? index.getX(i + 1) : i + 1).sub(a);
      c.fromBufferAttribute(points, index ? index.getX(i + 2) : i + 2).sub(a);
      const normal = b.cross(c);
      const facing = normal.dot(axle);
      if (Math.abs(facing) >= normal.length() * threshold)
        sum.addScaledVector(normal, Math.sign(facing));
    }
    if (sum.lengthSq() < 1e-10) {
      if (pass === 0) return axle;
      break;
    }
    axle.copy(sum).normalize();
  }
  disc.updateWorldMatrix(true, false);
  axle.applyNormalMatrix(new Matrix3().getNormalMatrix(disc.matrixWorld));
  if (axle.x < 0) axle.negate();
  return axle;
}
