import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  type Object3D,
} from "three";
import { isVehicleBodyMaterial } from "../../game/preview/garageVehiclePaint.ts";
import { surfaces, type Surface } from "./geometry.ts";
// One RGB microstructure set, packed into a single 128-square texture across vehicles.
// No image reads or edits to the original paint, decal, normal or glass maps.
let shared: DataTexture | undefined,
  users = 0;
function getSheet() {
  if (shared) return shared;
  const n = 128,
    data = new Uint8Array(n * n * 4);
  let seed = 7317;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < n; y++) {
    const band = rnd();
    for (let x = 0; x < n; x++) {
      const i = 4 * (y * n + x);
      const over = (Math.floor(x / 8) + Math.floor(y / 8)) % 4 < 2;
      const across = (over ? x : y) % 8;
      data[i] = 255 * rnd();
      data[i + 1] = (over ? 110 : 44) + 92 * Math.sin((Math.PI * (across + 0.5)) / 8) + (across % 2) * 21;
      data[i + 2] = band * 190 + 65 * rnd();
      data[i + 3] = 255;
    }
  }
  const tile = new DataTexture(data, n, n);
  tile.name = "Garage surface library";
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return (shared = tile);
}
export function surfaceController(root: Object3D, vehicle: string) {
  const paint = new Set<MeshStandardMaterial>();
  root.traverse((obj) => {
    if (obj instanceof Mesh)
      for (const m of [obj.material].flat()) {
        if (m instanceof MeshStandardMaterial && !m.transparent && isVehicleBodyMaterial(m.name, vehicle))
          paint.add(m);
      }
  });
  let selected: Surface = "Factory";
  const restore: (() => void)[] = [];
  function clear() {
    if (restore.length) {
      for (const fn of restore) fn();
      restore.length = 0;
      if (!--users) {
        shared?.dispose();
        shared = undefined;
      }
    }
    selected = "Factory";
  }
  function set(next: Surface) {
    if (next === selected) return;
    clear();
    if (next === "Factory" || !paint.size) return;
    selected = next;
    users++;
    const texture = getSheet();
    for (const m of paint) {
      const before = m.onBeforeCompile,
        key = m.customProgramCacheKey,
        original = key.call(m);
      m.customProgramCacheKey = () => original + "-surface-" + next;
      m.onBeforeCompile = function (shader, renderer) {
        before.call(this, shader, renderer);
        shader.uniforms.avSurface = { value: texture };
        shader.vertexShader =
          "varying vec3 avPosition;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\navPosition=position;",
          );
        shader.fragmentShader =
          "varying vec3 avPosition; uniform sampler2D avSurface;\n#define AV_COAT " +
          surfaces.indexOf(next) +
          "\n" +
          shader.fragmentShader
            .replace(
              "#include <color_fragment>",
              `
      vec2 avUV=vec2(avPosition.z+avPosition.x*.73,avPosition.y+avPosition.x*.69);
      vec3 avMicro=texture2D(avSurface,avUV*2.8).rgb;
      #if AV_COAT==1
        #ifdef FLAT_SHADED
          vec3 avN=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        #else
          vec3 avN=normalize(vNormal);
        #endif
        float avRim=pow(1.-clamp(abs(dot(avN,normalize(vViewPosition))),0.,1.),2.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.58,.99),.20*avRim)+.025*pow(avMicro.r,6.);
      #elif AV_COAT==2
        diffuseColor.rgb=(vec3(.035)+.07*diffuseColor.rgb)*(.28+1.25*avMicro.g);
      #else
        diffuseColor.rgb=mix(vec3(.47,.50,.53),diffuseColor.rgb,.13)*(.63+.64*avMicro.b);
      #endif
      #include <color_fragment>`,
            )
            .replace(
              "#include <roughnessmap_fragment>",
              `#include <roughnessmap_fragment>
      #if AV_COAT==1
       roughnessFactor=.17+.085*avMicro.r;
      #elif AV_COAT==2
       roughnessFactor=.24+.13*avMicro.g;
      #else
       roughnessFactor=.26+.26*avMicro.b;
      #endif`,
            )
            .replace(
              "#include <metalnessmap_fragment>",
              `#include <metalnessmap_fragment>
      #if AV_COAT==3
       metalnessFactor=.86;
      #elif AV_COAT==2
       metalnessFactor=.33;
      #else
       metalnessFactor=.29;
      #endif`,
            );
      };
      m.needsUpdate = true;
      restore.push(() => {
        m.onBeforeCompile = before;
        m.customProgramCacheKey = key;
        m.needsUpdate = true;
      });
    }
  }
  return { set, clear, count: paint.size };
}
