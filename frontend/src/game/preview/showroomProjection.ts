import { Mesh, MeshStandardMaterial, type Object3D } from "three";

// Real dimensions in meters. A garage-size vehicle keeps its regular finish.
export const needsProjection = (size: readonly number[]) =>
  Math.max(size[0], size[2]) > 6.5 || size[1] > 3.4;

export function projectShowroomModel(root: Object3D) {
  // Keep the actual hull, markings and vertex-painted miniatures in the
  // normal material pass. Only opaque surfaces receive the scale-model rim.
  const seen = new Set<MeshStandardMaterial>();
  const restore: Array<() => void> = [];
  root.traverseVisible(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!(material instanceof MeshStandardMaterial) || material.transparent || seen.has(material)) continue;
      seen.add(material);
      const compile = material.onBeforeCompile, cacheKey = material.customProgramCacheKey;
      const key = cacheKey.call(material);
      material.onBeforeCompile = function (shader, renderer) {
        compile.call(this, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
          float rim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
          float scan = smoothstep(.05, .41, fract(gl_FragCoord.y / 4.0));
          outgoingLight += diffuseColor.rgb * .18 + rim * vec3(.04, .19, .25) * (.7 + .3 * scan);
          #include <opaque_fragment>
        `);
      };
      material.customProgramCacheKey = () => key + "|showroom-rim";
      material.needsUpdate = true;
      restore.push(() => {
        material.onBeforeCompile = compile;
        material.customProgramCacheKey = cacheKey;
        material.needsUpdate = true;
      });
    }
  });
  return () => restore.splice(0).forEach(reset => reset());
}
