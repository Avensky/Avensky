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

export function checkPullRequest(base, cwd = process.cwd()) {
  if (!/^[a-f0-9]{40}$/.test(base ?? '')) return true;
  try {
    // The pull_request checkout is the proposed merge. Its first parent is
    // available at depth two. Include both names when a file is moved.
    const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (git('rev-parse', 'HEAD^1').trim() !== base) return true;
    const names = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--');
    return needsCharacters(names.split('\0').filter(Boolean));
  } catch {
    return true;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = process.env.GITHUB_EVENT_NAME !== 'pull_request' || checkPullRequest(process.env.BASE_SHA);
  console.log('characters=' + run);
}
