import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import type { Plugin } from "vite";

// Keep the recording session together in source. Emit individually cacheable
// clips so opening the garage never downloads a voice pack.
export function garageVoicePacks(): Plugin {
  const folder = new URL("../src/game/dialogue/packs/", import.meta.url);
  const urls: Record<string, string> = {};
  const clips = new Map<string, Uint8Array>();
  for (const pack of readdirSync(folder).filter(name => name.endsWith(".zip")).sort()) {
    const voice = pack.slice(0, -4);
    for (const [name, bytes] of Object.entries(unzipSync(readFileSync(new URL(pack, folder))))) {
      if (!name.startsWith(voice + "-") || !/^[a-z][a-z0-9_.-]+\.mp3$/.test(name) || urls[name])
        throw new Error(`Invalid garage voice take in ${pack}: ${name}`);
      const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
      const path = `assets/${name.slice(0, -4)}-${hash}.mp3`;
      urls[name] = "/" + path;
      clips.set(path, bytes);
    }
  }
  return {
    name: "garage-voice-packs",
    config: () => ({ define: { __GARAGE_STORY_TAKES__: JSON.stringify(urls) } }),
    generateBundle() {
      for (const [fileName, source] of clips) this.emitFile({ type: "asset", fileName, source });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const clip = clips.get(request.url?.split("?")[0].slice(1) ?? "");
        if (!clip) return next();
        response.setHeader("Content-Type", "audio/mpeg");
        response.end(Buffer.from(clip.buffer, clip.byteOffset, clip.byteLength));
      });
    },
  };
}
