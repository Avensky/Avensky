// vite.config.ts
import { execFile } from "node:child_process";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { garageBackdrop, GARAGE_MODEL_PATH } from "./src/theme/garageEntry.ts";
import { garageVoicePacks } from "./scripts/garage-voice-packs.mts";
import { exactRegionalCatalogs } from "./scripts/exact-regional-catalogs.mts";
import { build, defineConfig, loadEnv, type UserConfig, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

import { discoveredWardrobeCatalogFile, isWardrobeCatalogInput, wardrobeCatalogFile, wardrobeDirectory } from "./scripts/discover-wardrobe-garments.mts";
import { findVillagerModel, hasCharacterModel, hasCompleteGarmentPanels, hasCompatibleWardrobeRevision, installedPackedVesperPortrait, rookActorUrls, vesperActorUrls } from "./scripts/character-model-paths.mts";
import { cacheStagingReact } from "./scripts/staging-react-cache.mts";
import { prepareBuild } from "./scripts/prepare-build.mjs";
import { prepareRadio } from "./scripts/prepare-radio.mjs";
import { publicRoot, releaseOutput, stagingRelease, type StagingRelease } from "./scripts/staging-release.mjs";
import { isStreamedAsset, packAssetPaths } from "./src/assets/assetPaths.ts";
import { resolveDeploymentEnvironment } from "./src/net/deploymentEnvironment.ts";

const frontend = fileURLToPath(new URL(".", import.meta.url));

// Legacy media has no game/UI consumers. Keep the originals for
// local/source previews, but leave them out of bounded staging release archives.
const sourceOnlyPublicMedia = new Set([
  "/images/space.png",
  "/images/SEASTRIKE-2043.png",
  "/images/niwc.jpg",
  "/images/niwc2.jpg",
  "/images/niwc3.png",
  // Current heroes use /images/heroes/*.webp.
  "/portraits/boats/hawaii-rescue.png",
  // These old standalone effects have no consumers. Keep the active
  // car_start.mp3, current driving audio and every station track.
  "/sounds/accelerate.mp3",
  "/sounds/boost.mp3",
  "/sounds/crash.mp3",
  "/sounds/engine.mp3",
  "/sounds/honk.mp3",
  "/sounds/tire-brake.mp3",
  "/sounds/water.mp3",
]);

function assetDefines(release: StagingRelease | null) {
  const hasModel = (file: URL) => release
    ? file.href.startsWith(publicRoot.href) && Object.hasOwn(release.assets, "/" + decodeURIComponent(file.href.slice(publicRoot.href.length)))
    : hasCharacterModel(file);
  const heroesPreviewManifest = new URL("./public/models/heroes-generated/previews.json", import.meta.url);
  const heroesVehiclePreviews = release?.previews ?? (existsSync(heroesPreviewManifest)
    ? JSON.parse(readFileSync(heroesPreviewManifest, "utf8")) : {});
  const wardrobeSets: { id: string }[] = JSON.parse(readFileSync(new URL("../packages/wardrobe-catalog/character-wardrobe.json", import.meta.url), "utf8"));
  const standaloneCorsetIds = [...wardrobeSets.map(({ id }) => id),
    "gothic-laced-bodice", "gothic-underbust-vest", "gothic-underbust-vest-original-cut", "gothic-underbust-vest-tucked",
    "gothic-high-collar"];
  const standaloneCorsetLods = Object.fromEntries(standaloneCorsetIds.map(id => [id, {
    garage: hasModel(new URL(`./public/models/characters/female/wardrobe/corsets/${id}.garage.glb`, import.meta.url)),
    mobile: hasModel(new URL(`./public/models/characters/female/wardrobe/corsets/${id}.mobile.glb`, import.meta.url)),
  }]));
  const bundledWardrobeLods = Object.fromEntries(wardrobeSets.map(({ id }) => [id, {
    garage: hasModel(new URL(`./public/models/characters/wardrobe/${id}.garage.glb`, import.meta.url)),
    mobile: hasModel(new URL(`./public/models/characters/wardrobe/${id}.mobile.glb`, import.meta.url)),
  }]));

  const dressingRoomImports: { id: string; url: string; mobileUrl?: string; revisionUrl?: string; retired?: boolean }[] =
    [wardrobeCatalogFile, discoveredWardrobeCatalogFile, new URL("../packages/wardrobe-catalog/fitted-garments.json", import.meta.url),
      new URL("../packages/wardrobe-catalog/rook-original-outfits.json", import.meta.url),
      new URL("../packages/wardrobe-catalog/swimwear-exports.json", import.meta.url)]
      .flatMap(file => JSON.parse(readFileSync(file, "utf8")));
  const activeImports = dressingRoomImports.filter(item => !item.retired);
  const garmentFile = (url: string) => new URL(`./public${url}`, import.meta.url);
  const installedRevisions = activeImports.filter(({ id, revisionUrl, url }) =>
    revisionUrl && (release ? release.wardrobeRevisions.includes(id) && hasModel(garmentFile(revisionUrl))
      : hasCompatibleWardrobeRevision(garmentFile(revisionUrl), garmentFile(url))),
  ).map(({ id }) => id);
  const rookLayers: { source?: string; url?: string; size?: number; sha256?: string }[] =
    JSON.parse(readFileSync(new URL("../packages/wardrobe-catalog/rook-layer-pieces.json", import.meta.url), "utf8"));
  const tuckedHair = JSON.parse(readFileSync(new URL("../packages/wardrobe-catalog/rook-layer-support.json", import.meta.url), "utf8"));
  const installedRookLayers = [...rookLayers.filter(row => row.source === "medieval"), tuckedHair]
    .filter(row => row.url && (release ? release.assets[row.url]?.sha256 === row.sha256 : hasModel(garmentFile(row.url))))
    .map(row => row.url);
  const bagFolder = "/models/characters/female/props/bag-black-gold";
  const bagModelUrl = [
    `${bagFolder}/bag-black-gold-mobile.glb`,
    `${bagFolder}/bag-black-gold-garage.glb`,
    "/models/characters/props/bag-black-gold/bag-black-gold-mobile.glb",
    "/models/characters/props/bag-black-gold/bag-black-gold-garage.glb",
    "/models/characters/shop-bag.glb",
  ].find(url => hasModel(new URL(`./public${url}`, import.meta.url)));
  const rook = findVillagerModel("male", hasModel);
  const rookUrls = rookActorUrls(rook, publicRoot, hasModel);
  const vesper = findVillagerModel("female", hasModel);
  const { model: vesperModelUrl, portrait: authoredPortrait } = vesperActorUrls(vesper, publicRoot, hasModel);
  const portraitHash = authoredPortrait && release?.assets[authoredPortrait]?.sha256;
  const packedPath = portraitHash && "/models/characters/portraits-generated/vesper-" + portraitHash.slice(0, 16) + ".glb";
  const packedPortrait = release
    ? (packedPath && Object.hasOwn(release.assets, packedPath) ? packedPath : null)
    : installedPackedVesperPortrait(vesper);

  const fittedHair: { id: string; url: string; sha256: string }[] = JSON.parse(readFileSync(
    new URL("../packages/wardrobe-catalog/fitted-hair.json", import.meta.url), "utf8"));
  const activeHair = fittedHair.filter(style => release
    ? release.assets[style.url]?.sha256 === style.sha256
    : hasModel(garmentFile(style.url)));
  return {
    __FITTED_HAIR_IDS__: JSON.stringify(activeHair.map(style => style.id)),
    __STAGING_ASSET_RELEASE__: JSON.stringify(release && packAssetPaths(release.id, Object.keys(release.assets))),
    __HEROES_VEHICLE_PREVIEWS__: JSON.stringify(heroesVehiclePreviews),
    __ROOK_LAYER_ASSET_PATHS__: JSON.stringify(installedRookLayers),
    __DRESSING_ROOM_IMPORTED_IDS__: JSON.stringify(activeImports
      .filter(item => item.url && hasModel(garmentFile(item.url))).map(item => item.id)),
    __DRESSING_ROOM_MOBILE_IDS__: JSON.stringify(activeImports.filter(item => item.mobileUrl
      && hasModel(garmentFile(item.mobileUrl))
      && hasCompleteGarmentPanels(item.id, garmentFile(item.mobileUrl), release?.assets[item.mobileUrl]?.sha256)).map(item => item.id)),
    __DRESSING_ROOM_REVISION_IDS__: JSON.stringify(installedRevisions),
    __STANDALONE_CORSET_LODS__: JSON.stringify(standaloneCorsetLods),
    __BUNDLED_WARDROBE_LODS__: JSON.stringify(bundledWardrobeLods),
    __WARDROBE_SET_IDS__: JSON.stringify(Object.keys(bundledWardrobeLods).filter(id =>
      bundledWardrobeLods[id].garage || bundledWardrobeLods[id].mobile,
    )),
    __CHARACTER_BAG_URL__: JSON.stringify(bagModelUrl ?? null),
    __VILLAGER_MODEL_URL__: JSON.stringify(vesperModelUrl),
    __VILLAGER_PORTRAIT_URL__: JSON.stringify(packedPortrait ?? authoredPortrait),
    __CHARACTER_MODEL_FALLBACKS__: JSON.stringify({
      ...(packedPortrait && authoredPortrait ? { [packedPortrait]: authoredPortrait } : {}),
      ...rookUrls.fallbacks,
    }),
    __ROOK_MODEL_URL__: JSON.stringify(rookUrls.model),
    __ROOK_PORTRAIT_URL__: JSON.stringify(rookUrls.portrait),
    __ROOK_DORIAN_ENABLED__: JSON.stringify(rookUrls.dorian),
  };
}

export default defineConfig(async ({ command, mode }): Promise<UserConfig> => {
  const env = loadEnv(mode, frontend, "VITE_");
  const staging = resolveDeploymentEnvironment(mode, env.VITE_DEPLOY_ENV) === "staging";
  // Offline world fixtures need the staging feature gates with installed local
  // assets. This opt-in is serve-only; release builds always use the manifest.
  const localHubPreview = command === "serve" && process.env.AVENSKY_LOCAL_HUB_PREVIEW === "1";
  // Staging copies public files only in writeBundle. Start radio downloads
  // now, handle early failures immediately, and require success before copy.
  const radio = command === "build" && staging ? Promise.allSettled([prepareRadio()]) : null;
  if (command === "build") {
    if (!staging) await prepareRadio();
    prepareBuild(staging ? "staging" : "local");
  }
  const reactPlugins = react({ babel: { plugins: [["babel-plugin-react-compiler"]] } });
  if (command === "build" && mode === "staging" && staging && process.env.AVENSKY_REACT_CACHE) {
    cacheStagingReact(reactPlugins, frontend, process.env.AVENSKY_REACT_CACHE);
  }
  const release = staging && !localHubPreview ? stagingRelease(process.env.AVENSKY_PREBUILT_ASSETS) : null;
  return {
    publicDir: staging && command === "serve" && !localHubPreview ? false : undefined,
    define: { ...assetDefines(release),
      __REVIEW_COMMIT__: JSON.stringify(staging ? process.env.GITHUB_SHA ?? "local" : "local"),
      __GARAGE_MODEL_URL__: JSON.stringify(release
      ? "/__staging-assets/" + release.id + GARAGE_MODEL_PATH : GARAGE_MODEL_PATH) },
    // The road workbench has its own virtual bundle / preview build. Scanning all
    // preview HTML at app startup wasted work and attempted to resolve that bundle.
    optimizeDeps: { entries: ["index.html"] },
    build: {
      outDir: staging ? "dist-staging" : undefined,
      copyPublicDir: !staging,
      rollupOptions: {
        input: [
          fileURLToPath(new URL("./src/game/welcome/garageRoomElement.ts", import.meta.url)),
          fileURLToPath(new URL("./index.html", import.meta.url)),
          ...(staging ? [
            fileURLToPath(new URL("./reviews.html", import.meta.url)),
            fileURLToPath(new URL("./fleet-delivery.html", import.meta.url)),
          ] : []),
          fileURLToPath(new URL("./previews/wardrobe-asset.html", import.meta.url)),
          fileURLToPath(new URL("./previews/geographic-city.html", import.meta.url)),
          fileURLToPath(new URL("./previews/binational-atlas.html", import.meta.url)),
          fileURLToPath(new URL("./previews/freeway-atlas.html", import.meta.url)),
        ],
      },
    },
    // The pavement worker owns another copy of the exact terrain and
    // collision inputs. Apply the same lossless packing as the main thread.
    worker: { plugins: () => staging ? [exactRegionalCatalogs()] : [] },
    resolve: { dedupe: ["react", "react-dom", "three"] },
    plugins: [
      exactRegionalCatalogs(),
      garageVoicePacks(),
      {
        name: "startup-garage",
        transformIndexHtml: {
          order: "post",
          handler(html) {
            if (!html.includes("<!-- staging garage -->")) return html;
            // The startup image, preload and tab icon outlive a staging logout.
            // Serve the same SVG the public portal already allows without a cookie.
            if (staging && command === "build") html = html.replaceAll('"/images/logo.svg"', '"/__alpha/entry/logo.svg"');
            // Caddy falls back to index.html. Leave before the garage starts.
            if (staging && command === "build") html = html.replace("<head>", `<head>
              <script>if(location.pathname==='/reviews'||location.pathname==='/reviews/')location.replace('/reviews.html'+location.search+location.hash)</script>`);
            return html.replace("<!-- staging garage -->", garageBackdrop());
          },
        },
      },
      release && {
        name: "staging-public-files",
        generateBundle(_, bundle) {
          this.emitFile({ type: "asset", fileName: "review-build.json",
            source: JSON.stringify({ commit: process.env.GITHUB_SHA ?? "local" }) });
          const entry = Object.values(bundle).find(chunk => chunk.type === "chunk" && chunk.isEntry &&
            chunk.facadeModuleId?.endsWith("/game/welcome/garageRoomElement.ts"));
          if (!entry || entry.type !== "chunk") throw new Error("Missing live garage entry");
          const modules = new Set<string>();
          function include(file: string) {
            const chunk = bundle[file];
            if (modules.has("/" + file) || !chunk || chunk.type !== "chunk") return;
            modules.add("/" + file);
            for (const dependency of chunk.imports) include(dependency);
          }
          include(entry.fileName);
          this.emitFile({ type: "asset", fileName: "images/garage-runtime.json", source: JSON.stringify({
            entry: "/" + entry.fileName, modules: [...modules], model: "/__staging-assets/" + release.id + GARAGE_MODEL_PATH,
          }) });
        },
        async writeBundle(options) {
          // The optional controller keyboard is independent of the shared garage module graph.
          for (const [name, entry] of [["sign-in-controller", "signInController.tsx"]]) await build({
            configFile: false, root: frontend, publicDir: false,
            define: { "process.env.NODE_ENV": JSON.stringify("production") },
            build: {
              outDir: resolve(frontend, options.dir ?? "dist-staging", "images"), emptyOutDir: false,
              lib: {
                entry: resolve(frontend, "src/game/welcome", entry),
                formats: ["es"], fileName: () => name + ".js", cssFileName: name,
              },
              rollupOptions: { output: { inlineDynamicImports: true } },
            },
          });
          if (radio) {
            const [result] = await radio;
            if (result.status === "rejected") throw result.reason;
          }
          const source = fileURLToPath(publicRoot);
          cpSync(source, resolve(frontend, options.dir ?? "dist-staging"), {
            recursive: true,
            filter: file => {
              const path = "/" + relative(source, file).split(sep).join("/");
              return !/\.glb$/i.test(path) && !isStreamedAsset(path) && !path.startsWith("/models/heroes-generated/")
                && !sourceOnlyPublicMedia.has(path);
            },
          });
          mkdirSync(new URL(".", releaseOutput), { recursive: true });
          const temporary = new URL(releaseOutput.href + "." + process.pid);
          writeFileSync(temporary, JSON.stringify(release) + "\n");
          renameSync(temporary, releaseOutput);
        },
      },
      {
        name: "installed-map-catalog",
        configureServer(server: ViteDevServer) {
          const directory = fileURLToPath(new URL("../avenlab-server/src/assets/blocks/", import.meta.url));
          const script = fileURLToPath(new URL("../scripts/sync-world-builder-map.mjs", import.meta.url));
          let timer: ReturnType<typeof setTimeout>;
          const refresh = (file: string) => {
            if (!resolve(file).startsWith(resolve(directory) + sep) || !file.endsWith("_colliders.json")) return;
            clearTimeout(timer);
            timer = setTimeout(() => execFile(process.execPath, [script], error => {
              if (error) server.config.logger.error(error.message);
              else server.ws.send({ type: "full-reload" });
            }), 200);
          };
          server.watcher.add(directory);
          server.watcher.on("add", refresh).on("change", refresh).on("unlink", refresh);
          server.httpServer?.once("close", () => { clearTimeout(timer); server.watcher.off("add", refresh).off("change", refresh).off("unlink", refresh); });
        },
      },
      {
        name: "installed-wardrobe-catalog",
        configureServer(server: ViteDevServer) {
          let timer: ReturnType<typeof setTimeout>;
          const refresh = (file: string) => {
            if (!isWardrobeCatalogInput(file)) return;
            clearTimeout(timer);
            timer = setTimeout(() => server.restart().catch(error => server.config.logger.error(String(error))), 250);
          };
          server.watcher.add([wardrobeCatalogFile, discoveredWardrobeCatalogFile, wardrobeDirectory].map(file => fileURLToPath(file)));
          server.watcher.on("add", refresh).on("change", refresh).on("unlink", refresh);
          server.httpServer?.once("close", () => { clearTimeout(timer); server.watcher.off("add", refresh).off("change", refresh).off("unlink", refresh); });
        },
      },
      reactPlugins,
      tailwindcss(),
    ],
    server: {
      port: 5174,
    },
  };
});
