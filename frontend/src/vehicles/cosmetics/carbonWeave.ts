import { Color, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { isVehicleBodyMaterial, setVeyrite, shadeVeyrite, veyriteSkin } from "../../game/preview/garageVehiclePaint.ts";
import { underCamaroCoat } from "../../game/preview/camaroPaint.ts";

export const CARBON = "#292e34";
const graphite = new Color(CARBON);

// Use object coordinates so opening a door or rotating the turntable cannot
// slide the weave. Blend to solid graphite before individual tows alias.
export function installWeave(material: MeshStandardMaterial, enabled: { value: boolean }, deckOnly = false) {
  const compile = material.onBeforeCompile, cache = material.customProgramCacheKey;
  const key = cache.call(material);
  material.customProgramCacheKey = () => key + "|twill-1";
  material.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.avGraphite = {value:graphite};
    shader.uniforms.avWeave = enabled;
    shader.vertexShader = "varying vec3 avLocal;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n avLocal = position;");
    shader.fragmentShader = "varying vec3 avLocal; uniform vec3 avGraphite; uniform bool avWeave;\n" +
      shader.fragmentShader.replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        if (avWeave) {
          vec3 n = abs(cross(dFdx(avLocal),dFdy(avLocal)));
          vec2 plane = n.y > max(n.x,n.z) ? avLocal.xz : (n.x > n.z ? avLocal.zy : avLocal.xy);
          vec2 uv = plane * 155.0;
          vec2 footprint = fwidth(uv);
          float visible = 1.0-smoothstep(.34, .96, max(footprint.x,footprint.y));
          // Match the final linear pigment after panel overrides and vinyl.
          vec3 delta = diffuseColor.rgb - avGraphite;
          if (dot(delta,delta) < .00000012 && visible > 0.0) {
            vec2 cell = floor(uv);
            float over = step(2.0,mod(cell.x-cell.y,4.0));
            float strand = mix(uv.x,uv.y,over);
            float crest = sin(fract(strand)*3.14159265);
            float tow = mix(.55,1.28,over) * (.62 + .57*crest);
            diffuseColor.rgb *= mix(1.0,tow,visible);
            roughnessFactor = clamp(roughnessFactor + (.5-over)*.105*visible,.08,1.0);
          }
        }`);
    shadeVeyrite(shader, deckOnly);
  };
  material.needsUpdate = true;
  return () => {
    setVeyrite(material);
    material.onBeforeCompile = compile;
    material.customProgramCacheKey = cache;
    material.needsUpdate = true;
  };
}

export function mountWeave(root: Object3D, model: string) {
  const enabled = {value:false};
  const materials = new Map<MeshStandardMaterial, string>();
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (m instanceof MeshStandardMaterial && isVehicleBodyMaterial(m.name,model)) materials.set(m, mesh.name);
    }
  });
  // These rear panels share a draw with the raised wing. Reuse the fitted
  // deck mask. Standalone spoiler meshes never receive the pearl coat.
  const release = Array.from(materials, ([m,name]) => {
    const deckOnly = name === "TRUNK_WING" || name === "boot_ok001_2" || name.startsWith("tWing6a_");
    const mount = () => installWeave(m,enabled,deckOnly);
    return model === "camaro" ? underCamaroCoat(m, mount) : mount();
  });
  return {
    update(style?: { body?: string; skin?: string }) {
      const skin = veyriteSkin(style);
      for (const [material,name] of materials) {
        if (!/spoiler/i.test(name)) setVeyrite(material, skin);
      }
      enabled.value = Object.entries(style ?? {}).some(([k,v]) =>
        (k === "body" || k.endsWith("Color") || k.endsWith("Accent")) && typeof v === "string" && v.toLowerCase() === CARBON);
    },
    dispose() { release.splice(0).forEach(undo=>undo()); },
  };
}
