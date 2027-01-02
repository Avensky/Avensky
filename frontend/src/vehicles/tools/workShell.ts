import type { BufferGeometry, Mesh } from "three";

// A work rig borrows a prepared body while it animates a subset. Its
// mirror pane can be released first on model changes. Track only these
// substitutions so either teardown order can restore the original draw.
const sources = new WeakMap<BufferGeometry, BufferGeometry>();
export function mountWorkShell(mesh: Mesh, shell: BufferGeometry) {
  sources.set(shell, mesh.geometry);
  mesh.geometry = shell;
}
export function workShellSource(geometry: BufferGeometry) {
  return sources.get(geometry) ?? geometry;
}
