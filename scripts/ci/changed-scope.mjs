#!/usr/bin/env node
// Classify PR file changes conservatively. Missing input means run everything.
// Only explicitly scoped changes may skip expensive, unrelated integration suites.
import { readFileSync } from "node:fs";

export function normalizePaths(input) {
  return String(input).split(/\r?\n/).map(path => path.trim()).filter(Boolean);
}

const worldServerPatterns = [
  /^avenlab-server\//,
  /^frontend\/src\/worldBuilder\/(?:document|generation|scene|props)\//,
  /^frontend\/src\/navigation\/lanes\//,
  /^frontend\/src\/world\//,
  /^frontend\/tests\/(?:three-cit|three-city|city-service|city-street|world-scene|world-rail|terrain-|road-|geo-|binational-|alpine-|river-valley)/,
  /^deploy\/staging-access\/(?:three-cities|driver-fixture)/,
  /^scripts\/(?:build-(?:three-city|binational|driving|highway)|sync-world-builder|world-prop-catalog)/,
  /^\.github\/workflows\/world-builder-placement\.yml$/,
];
export function needsWorldServer(paths) {
  return !paths.length || paths.some(path => worldServerPatterns.some(pattern => pattern.test(path)));
}

// An allowlist is safer than a denylist: unknown files always retain the full
// character, wardrobe and visual-art coverage.
const safeWithoutWardrobe = [
  /^docs\//, /^\.github\/workflows\/cloud-assets\.yml$/,
  /^frontend\/src\/worldBuilder\//,
  /^frontend\/src\/game\/hub\//,
  /^frontend\/src\/store\/(?:missions|social|session|world)\//,
  /^frontend\/src\/navigation\//,
  /^frontend\/tests\/(?:world-|geo-|binational-|river-|lake-|terrain-|road-|dispatch-|taxi-|rideshare-|transport-|garage-resume)/,
  /^scripts\/ci\//,
  /^avenlab-server\//,
];
// For the expensive full server environment suite, skip only changes that
// cannot alter server state, wire protocols, collision or world persistence.
const safeWithoutEnvironmentServer = [
  /^docs\//,
  /^frontend\/src\/worldBuilder\/(?:panels|components)\//,
  /^frontend\/src\/game\/hub\/(?:HarborPhone\.tsx|harborPhone\.css)$/,
  /^frontend\/tests\/(?:world-project|ci-changed-scope|world-garage-resume)/,
  /^frontend\/src\/game\/preview\/worldGarageResume\.ts$/,
];
export function needsEnvironmentServer(paths) {
  return !paths.length || paths.some(path => !safeWithoutEnvironmentServer.some(pattern => pattern.test(path)));
}

export function needsWardrobeIntegration(paths) {
  return !paths.length || paths.some(path => !safeWithoutWardrobe.some(pattern => pattern.test(path)));
}

if (process.argv[1] && /changed-scope\.mjs$/.test(process.argv[1])) {
  const mode = process.argv[2];
  const paths = normalizePaths(readFileSync(0, "utf8"));
  const value = mode === "world-server" ? needsWorldServer(paths)
    : mode === "wardrobe" ? needsWardrobeIntegration(paths)
    : mode === "environment-server" ? needsEnvironmentServer(paths) : null;
  if (value === null) {
    process.stderr.write("Usage: changed-scope.mjs world-server|wardrobe|environment-server < changed-files.txt\n");
    process.exitCode = 2;
  } else {
    process.stdout.write(value ? "true\n" : "false\n");
  }
}
