import type { SpotLight } from "three";

const lowBeams = new WeakMap<
  SpotLight,
  { intensity: number; distance: number; y: number }
>();

/** Three includes the visible light and shadow counts in every lit shader's
 * program key. Keep the two slots stable and change only their output. */
export function setHeadlightOutput(light: SpotLight, intensity: number) {
  light.intensity = intensity;
  light.shadow.autoUpdate = intensity > 0;
  if (!intensity) light.shadow.needsUpdate = false;
}

/** Preserve the driver's low-beam calibration across flashes and power cycles. */
export function applyHeadlightBeam(
  light: SpotLight | null,
  enabled: boolean,
  high: boolean,
) {
  if (!light) return;
  let low = lowBeams.get(light);
  if (!low) {
    low = {
      intensity: light.intensity,
      distance: light.distance,
      y: light.target.position.y,
    };
    lowBeams.set(light, low);
  }
  setHeadlightOutput(light, enabled ? low.intensity * (high ? 1.8 : 1) : 0);
  light.distance = low.distance * (high ? 1.5 : 1);
  light.target.position.y = high ? light.position.y + 0.05 : low.y;
}
