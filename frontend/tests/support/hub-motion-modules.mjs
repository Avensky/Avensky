// These animation tests exercise the same Vite-transformed module graph as
// the client. Native Node strip-types cannot resolve this repo's extensionless
// internal TS imports (e.g. garageEmotes), which produced false CI failures.
import { after } from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  mode: "staging",
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(async () => { await vite.close(); });
const motion = await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
const presentation = await vite.ssrLoadModule("/src/game/hub/hubMotionPresentation.ts");
export const { hubMotionWeights, createHubCharacterEmotes, applyReverseGait } = motion;
export const { createHubMotionPresentation } = presentation;
export const { createHubJumpEmotes, detailJumpPose, sampleJumpAirWeights, sampleJumpTransitionWeights,
  HUB_JUMP_MOTIONS, JUMP_LAUNCH_SECONDS, JUMP_LAND_SECONDS } =
  await vite.ssrLoadModule("/src/game/hub/hubJumpMotion.ts");
export const { createHubVaultEmotes, detailVaultPose, vaultBlend, VAULT_MOTIONS,
  VAULT_ASCEND_END, VAULT_CROSS_END, DEFAULT_VAULT_RIG } =
  await vite.ssrLoadModule("/src/game/hub/hubVaultMotion.ts");
export const { HUB_GAITS, gaitCycleDistance, sampleHubGait, sampleGaitFoot } =
  await vite.ssrLoadModule("/src/game/hub/hubGait.ts");
