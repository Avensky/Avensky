import type { Camera, Scene, WebGLRenderer } from "three";

/** Frame callbacks may run while the scoreboard suppresses drawing. Observe
 * the completed canvas scene instead, excluding reflection/upload targets. */
export function observeRegionalRenderedFrame(scene: Scene, renderer: WebGLRenderer,
  camera: () => Camera, presented: () => void) {
  const previous = scene.onAfterRender;
  const after: Scene["onAfterRender"] = function (this: Scene, ...args) {
    previous.apply(this, args);
    if (args[0] === renderer && args[1] === scene && args[2] === camera() && renderer.getRenderTarget() === null)
      presented();
  };
  scene.onAfterRender = after;
  return () => { if (scene.onAfterRender === after) scene.onAfterRender = previous; };
}
