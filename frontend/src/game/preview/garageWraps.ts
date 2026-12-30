import {Box3, Color, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Object3D} from 'three';
import {isVehicleBodyMaterial} from './garageVehiclePaint.ts';
import {wheelStudyAvailable} from '../heroes/wheelStudio.ts';

export const STRIPES = [
  'Original paint', 'Twin competition', 'Endurance center', 'Offset sprint',
  'Rocker stripe', 'Double pinstripe', 'Rally sash', 'Tricolor trail',
  'Two-tone belt', 'Checker band', 'Fender hashes', 'Side spear', 'Sunset gradient',
] as const;
export type WrapPreview = {id:string; style:number; ink:string; accent:string};

// Lighting and mirror projections also declare side and across in main().
// Keep pattern temporaries local when all three hooks share a shader.
const paintPattern = `{
float across = abs(avPanel.x);
float side = abs(avPanel.y - .30);
float nose = avPanel.z;
float stripe = -1.0;
if (avStyle == 1) {
  float d = abs(across - .075);
  if (d < .057) stripe = d < .047 ? 0.0 : 1.0;
} else if (avStyle == 2 && across < .12) {
  stripe = across < .10 ? 0.0 : 1.0;
} else if (avStyle == 3) {
  if (abs(avPanel.x + .18) < .05) stripe = 0.0;
  if (abs(avPanel.x + .10) < .012) stripe = 1.0;
} else if (avStyle == 4 && avPanel.y < .17) {
  stripe = avPanel.y < .147 ? 0.0 : 1.0;
} else if (avStyle == 5) {
  if (abs(side - .019) < .006) stripe = avPanel.y < .30 ? 0.0 : 1.0;
} else if (avStyle == 6) {
  float d = abs(nose - avPanel.y * .33 + .12);
  if (d < .085) stripe = d < .067 ? 0.0 : 1.0;
} else if (avStyle == 7) {
  float d = avPanel.y - .18 - .20 * smoothstep(.03, .22, nose);
  if (abs(d) < .084) stripe = floor((d + .084) / .056) * .5;
} else if (avStyle == 8 && avPanel.y < .38) {
  stripe = avPanel.y < .36 ? 0.0 : 1.0;
} else if (avStyle == 9 && side < .075) {
  stripe = mod(floor(nose * 48.0) + floor((avPanel.y - .225) * 20.0), 2.0);
} else if (avStyle == 10) {
  float d = abs(abs(nose + .32 - avPanel.y * .12) - .047);
  if (d < .018) stripe = d < .014 ? 0.0 : 1.0;
} else if (avStyle == 11) {
  float d = abs(avPanel.y - .27 - .20 * nose);
  if (d < .10 * (.5 - nose)) stripe = d < .07 * (.5 - nose) ? 0.0 : 1.0;
} else if (avStyle == 12 && side < .115) {
  stripe = clamp((avPanel.y - .185) / .23, 0.0, 1.0);
}
if (stripe >= 0.0) diffuseColor.rgb = mix(avInk, avAccent, stripe);
}`;

// Three can reuse a compiled stripe program without calling onBeforeCompile
// when the menu reopens. Keep the same uniform objects for this prepared car.
function stripeUniforms() {
  return {
    avProject:{value:new Matrix4()}, avStyle:{value:0},
    avInk:{value:new Color()}, avAccent:{value:new Color()},
  };
}
const byVehicle = new WeakMap<Object3D,ReturnType<typeof stripeUniforms>>();

// Use a single normalized body space across panel seams. Keep the placement on
// the garage vehicle as its parent rotates. No UV or texture edits are needed.
export function bindGarageWrap(root: Object3D, id: string) {
  if (!wheelStudyAvailable(id)) return null;
  const surfaces = new Set<MeshStandardMaterial>();
  const bounds = new Box3();
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const local = new Matrix4();
  root.traverse(object => {
    if (!(object instanceof Mesh) || 'isInstancedMesh' in object) return;
    const slots = Array.isArray(object.material) ? object.material : [object.material];
    let used = false;
    for (const material of slots) {
      if (!(material instanceof MeshStandardMaterial) || material.transparent
          || !isVehicleBodyMaterial(material.name,id)) continue;
      surfaces.add(material);
      used = true;
    }
    if (!used) return;
    const geometry = object.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (geometry.boundingBox) bounds.union(geometry.boundingBox.clone()
      .applyMatrix4(local.multiplyMatrices(inverse,object.matrixWorld)));
  });
  const size = bounds.getSize(new Vector3());
  if (!surfaces.size || !(Math.min(size.x, size.y, size.z) > 0)
      || !Number.isFinite(size.length())) return null;
  const center = bounds.getCenter(new Vector3());
  const normalize = new Matrix4().makeScale(1/size.x, 1/size.y, 1/size.z)
    .multiply(new Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z));
  if (size.x > size.z) normalize.premultiply(new Matrix4().makeRotationY(Math.PI/2));
  const uniforms = byVehicle.get(root) ?? stripeUniforms();
  byVehicle.set(root,uniforms);
  const projection = uniforms.avProject.value;
  const restore: Array<()=>void> = [];
  for (const material of surfaces) {
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
    const render = material.onBeforeRender, previous = material.customProgramCacheKey();
    material.onBeforeRender = function (...args) {
      render.apply(this,args);
      projection.multiplyMatrices(normalize,inverse.copy(root.matrixWorld).invert());
    };
    material.onBeforeCompile = function(shader, renderer) {
      compile.call(this,shader,renderer);
      if (!shader.vertexShader.includes('#include <project_vertex>')
          || !shader.fragmentShader.includes('#include <color_fragment>')) return;
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader = 'uniform mat4 avProject; varying vec3 avPanel;\n' +
        shader.vertexShader.replace('#include <project_vertex>',
          'avPanel = (avProject * modelMatrix * vec4(transformed,1.0)).xyz;\n#include <project_vertex>');
      // The workshop resolves hood, trunk and part overrides at roughness.
      // Apply the preview afterwards so solid panels cannot erase stripes.
      const slot = shader.fragmentShader.includes('#include <metalnessmap_fragment>')
        ? '#include <metalnessmap_fragment>' : '#include <color_fragment>';
      shader.fragmentShader = 'uniform int avStyle; uniform vec3 avInk, avAccent; varying vec3 avPanel;\n' +
        shader.fragmentShader.replace(slot, slot + '\n' + paintPattern);
    };
    material.customProgramCacheKey = () => previous + '|garage-wrap-1';
    material.needsUpdate = true;
    restore.push(()=>{
      material.onBeforeCompile = compile;
      material.onBeforeRender = render;
      material.customProgramCacheKey = key;
      material.needsUpdate = true;
    });
  }
  return {
    apply(w: WrapPreview) {
      if (!restore.length) return;
      uniforms.avStyle.value = w.id===id && Number.isInteger(w.style) &&
        w.style>0 && w.style<STRIPES.length ? w.style : 0;
      uniforms.avInk.value.set(w.ink);
      uniforms.avAccent.value.set(w.accent);
    },
    dispose() {
      if (!restore.length) return;
      uniforms.avStyle.value = 0;
      restore.splice(0).forEach(release=>release());
    },
  };
}
