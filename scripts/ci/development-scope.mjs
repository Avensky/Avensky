import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Only isolated edits can omit the extended character suite. Shared controls,
// drivers, onboarding, assets, dependencies and unfamiliar paths run everything.
const isolated = [
  /^frontend\/src\/(worldBuilder|world|navigation\/lanes)\//,
  /^frontend\/src\/vehicles\/cockpit\/(racingGauges|brzInstrument(?:s|Detail|Layers)|brz(?:LampAtlas|DialFinish|MapRange|RadioControls)|nativeConsoleNavigation)\.ts$/,
  /^frontend\/tests\/(world-builder|world-editor|transport-lane|driving-map|frs-gauge)[-.]/,
  /^scripts\/(build-[^/]+-colliders|sync-world-builder-map)\.mjs$/,
  /^avenlab-server\/src\/assets\/(navigation|blocks|models\/tricity-buildings\.json)(\/|$)/,
  /^docs\//,
];

export function needsCharacters(paths) {
  return !paths.length || paths.some(file => !isolated.some(pattern => pattern.test(file)));
}

// The map export and several Rust tests read frontend data and fixtures.
// Skip server work only for known presentation files. Never infer isolation
// from a frontend/ prefix, and keep shared editor and network changes covered.
const presentation = [
  /^frontend\/src\/worldBuilder\/(?:[^/]+\.css|components\/(?:EditorArtwork|LandscapePicture|PrefabPortrait)\.tsx)$/,
  /^frontend\/src\/world\/(?:skyShader|weatherShader|cloudNoise|tireParticleShader|stormFlash)\.ts$/,
  /^frontend\/src\/world\/(?:WorldRain|WeatherSky|AuroraSky|StormLightning|TireSpray|ShoreSpray|WetPavement)\.tsx$/,
  /^frontend\/src\/game\/hub\/(?:HubCamera\.tsx|hubPassengerCamera\.ts|hubCameraObstruction\.ts)$/,
  /^frontend\/src\/ui\/(?:tornadoNotice\.css|TornadoNotice\.tsx)$/,
  /^frontend\/src\/audio\/(?:stormThunder|weather\w*)\.ts$/,
  /^frontend\/src\/vehicles\/cockpit\/nativeConsoleNavigation\.ts$/,
  /^frontend\/tests\/(?:weather|world-editor|frs-gauge)-[^/]+\.test\.mjs$/,
  /^docs\//,
];

export function needsServer(paths) {
  return !paths.length || paths.some(file => !presentation.some(pattern => pattern.test(file)));
}

export function changedPaths(base, cwd = process.cwd()) {
  if (!/^[a-f0-9]{40}$/.test(base ?? '')) return [];
  try {
    // The pull_request checkout is the proposed merge. Its first parent is
    // available at depth two. Include both names when a file is moved.
    const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (git('rev-parse', 'HEAD^1').trim() !== base) return [];
    const names = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--');
    return names.split('\0').filter(Boolean);
  } catch {
    return [];
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = process.env.GITHUB_EVENT_NAME === 'pull_request' ? changedPaths(process.env.BASE_SHA) : [];
  console.log('characters=' + needsCharacters(paths));
  console.log('server=' + needsServer(paths));
}
