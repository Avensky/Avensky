import { createPopupWink } from "./popupWink.ts";

// Owned by one car. The detailed body, projected beams and batched lens faces
// can mount independently. All three see the same R3F clock and hinge angle.
export function createAe86Lighting() {
  const lids = createPopupWink(-Math.PI / 3);
  let angle = 0, lastFrame = -1;
  let fogs: ((powered: boolean) => void) | undefined;
  return {
    lids,
    lift(frame: number, dt: number, on: boolean, high: boolean, playerMask = 0) {
      if (frame !== lastFrame) {
        const target = on || high ? -Math.PI / 3 : 0;
        angle += (target - angle) * (1 - Math.exp(-(high ? 22 : 5) * Math.max(0, dt)));
        lids.step(dt, angle, playerMask);
        lastFrame = frame;
      }
      return angle;
    },
    // Keep the factory pair until the fitted meshes actually mount. This
    // covers unloaded packs, distant traffic and the return to stock.
    mountFogs(setPower: (powered: boolean) => void) {
      fogs?.(false);
      fogs = setPower;
      return () => {
        if (fogs !== setPower) return;
        fogs(false);
        fogs = undefined;
      };
    },
    updateFogs(low: boolean, lostCovers = 0) {
      if (!fogs) return lostCovers;
      fogs(low && !(lostCovers & 1));
      // Bits 0–1 belong to bumper damage. Bit 2 hides just the stock fogs.
      return lostCovers | 4;
    },
  };
}

export type Ae86Lighting = ReturnType<typeof createAe86Lighting>;
