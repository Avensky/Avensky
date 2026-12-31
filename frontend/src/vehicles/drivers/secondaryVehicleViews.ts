import type { Camera } from "three";

export type SecondaryVehicleView = { camera: Camera; width: number; height: number };
const owners = new Map<string, { token: object; view?: SecondaryVehicleView }>();
let views: readonly SecondaryVehicleView[] = [];
const publish = () => { views = [...owners.values()].flatMap(owner => owner.view ? [owner.view] : []); };

/** Cameras stay owned by their renderer. Fleet visibility samples their current
 * matrices at its existing cadence, using each render target's pixel budget. */
export const readSecondaryVehicleViews = () => views;

export function bindSecondaryVehicleView(key: string) {
  const token = {}, previous = owners.get(key);
  owners.set(key, { token });
  if (previous?.view) publish();
  return {
    update(camera: Camera | null, viewport?: { width: number; height: number }) {
      const owner = owners.get(key);
      if (owner?.token !== token) return;
      const width = viewport?.width, height = viewport?.height;
      const valid = camera && typeof width === "number" && Number.isFinite(width) && width > 0 &&
        typeof height === "number" && Number.isFinite(height) && height > 0;
      if (!valid) {
        if (owner.view) { owner.view = undefined; publish(); }
        return;
      }
      if (owner.view?.camera === camera && owner.view.width === width && owner.view.height === height) return;
      owner.view = { camera, width, height };
      publish();
    },
    dispose() {
      const owner = owners.get(key);
      if (owner?.token !== token) return;
      owners.delete(key);
      if (owner.view) publish();
    },
  };
}
