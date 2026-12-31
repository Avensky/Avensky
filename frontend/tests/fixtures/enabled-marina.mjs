import marina from "../../../avenlab-server/src/assets/staging-marina-layout.json" with { type: "json" };
import { fileURLToPath } from "node:url";

export const enabledMarinaVite = {
  root: fileURLToPath(new URL("../../", import.meta.url)),
  configFile: false, appType: "custom", logLevel: "error",
  esbuild: { jsx: "automatic" },
  server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [{
    name: "enabled-marina-fixture",
    enforce: "pre",
    resolveId(id) {
      if (id.endsWith("/staging-marina-layout.json")) return "\0enabled-marina-layout";
    },
    load(id) {
      if (id === "\0enabled-marina-layout") return "export default " + JSON.stringify({ ...marina, collectionEnabled: true });
    },
  }],
};
