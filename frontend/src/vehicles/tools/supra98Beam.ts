import { Vector3, type SpotLight } from "three";

const origins = new WeakMap<SpotLight, { low: Vector3; high: Vector3 }>();

// Read the installed low projector once, after the rig applies any model
// scale. The main beams use the inner bowls, 10 mm ahead of the covers.
export function setSupra98BeamOrigin(light: SpotLight, low: readonly number[], high: boolean) {
  let pair = origins.get(light);
  if (!pair) {
    const scale = light.position.z / low[2];
    const inner = new Vector3(low[0] < 0 ? -.330 : .344, .466, 1.747);
    pair = { low: light.position.clone(), high: inner.multiplyScalar(scale) };
    origins.set(light, pair);
  }
  const next = high ? pair.high : pair.low;
  if (light.position.equals(next)) return;
  // Move the target with the lamp. Throw and aim stay in world metres.
  light.target.position.sub(light.position).add(next);
  light.position.copy(next);
}
