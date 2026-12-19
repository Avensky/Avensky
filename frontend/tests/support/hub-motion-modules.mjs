// These animation tests exercise the same Vite-transformed module graph as
// the client. Native Node strip-types cannot resolve this repo's extensionless
// internal TS imports (e.g. garageEmotes), which produced false CI failures.
import { fileURLToPath } from "node:url";
import { after } from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false, root: fileURLToPath(new URL("../../", import.meta.url)),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
  logLevel: "error",
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(async () => { await vite.close(); });
const motion = await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
const presentation = await vite.ssrLoadModule("/src/game/hub/hubMotionPresentation.ts");
export const { hubMotionWeights, createHubCharacterEmotes } = motion;
export const { createHubMotionPresentation } = presentation;
