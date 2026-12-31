import { withReflector } from "./lampReflector.ts";
import { MeshStandardMaterial, type Material, type Mesh } from "three";

// Left and right share one untextured cover. Use vehicle-local metres, centred
// on the measured optical axis. The original reflector cups stay behind it.
export const ae86Optics = /* glsl */`
  // Only the lower bulb of the stacked pair has a clear reverse chamber.
  bool ae86Reverse(vec3 p) {
    float x = abs(p.x + .029);
    return p.z < -1.88 && x >= .440 && x <= .504 && p.y >= .628 && p.y <= .682;
  }
  float ribbing(vec3 p) {
    vec2 grid = vec2(abs(p.x + .029) + abs(p.z) * .25, p.y) * vec2(670., 920.);
    vec2 contrast = 1. - smoothstep(vec2(1.), vec2(4.), fwidth(grid));
    return dot(contrast * cos(grid), vec2(.10,.08));
  }
  float filament(vec3 p) {
    float x = abs(p.x + .029);
    vec2 delta;
    if (p.z < 0.) {
      // Two large stop cups, two stacked bulbs, and the outer amber chamber.
      float center = x > .64 ? .683 : x > .52 ? .574 : x > .43 ? .472 : .376;
      float height = center == .472 ? abs(p.y - .685) - .032 : p.y - .685;
      delta = vec2((x-center)*18., height*16.);
    } else if (p.z > 2.) {
      delta = (vec2(x,p.y)-vec2(.525,.477))*vec2(12.,28.);
    } else {
      delta = (p.zy-vec2(1.86,.594))*vec2(20.,34.);
    }
    return 1. / (1. + 6. * dot(delta,delta));
  }
`;

const coverShader: MeshStandardMaterial["onBeforeCompile"] = shader => {
  shader.vertexShader = "varying vec3 pane;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
    #include <begin_vertex>
    pane = position;
    #ifndef AE86_FLEET_GLASS
      pane.y -= .004961;
    #endif
  `);
  shader.fragmentShader = "varying vec3 pane;\n" + ae86Optics + shader.fragmentShader.replace("#include <color_fragment>", `
    #include <color_fragment>
    float x = abs(pane.x + .029);
    bool clearPane = ae86Reverse(pane);
    // The narrow inboard strip is passive, with no bulb behind it.
    float ae86Marker = pane.z < -1.88 && x >= .304 && x < .336 &&
      pane.y >= .628 && pane.y <= .735 ? 1. : 0.;
    bool amberPane = pane.z > 0. || x >= .64;
    vec3 dye = amberPane ? vec3(.46,.074,.002) : vec3(.36,.002,.005);
    float prism = ribbing(pane);
    diffuseColor.rgb = (clearPane ? vec3(.57,.61,.63) : dye) * (.70 + prism + .32 * filament(pane));
    diffuseColor.a *= clearPane ? .35 : 1. + prism * .35;
  `);
  shader.fragmentShader = withReflector(shader.fragmentShader, "ae86Marker");
};

export function ae86LensMaterial(source?: MeshStandardMaterial) {
  const cover = source ? source.clone() : new MeshStandardMaterial({ name: "LampCovers" });
  cover.transparent = true;
  cover.depthWrite = false;
  cover.alphaTest = 0;
  cover.opacity = .76;
  cover.roughness = .23;
  cover.metalness = 0;
  cover.forceSinglePass = true;
  // The simplified glass is already in vehicle space.
  cover.onBeforeCompile = source ? coverShader : (shader, renderer) => {
    coverShader(shader, renderer);
    shader.vertexShader = "#define AE86_FLEET_GLASS 1\n" + shader.vertexShader;
  };
  return cover;
}

export function ae86LampPart(node: Mesh, source: Material) {
  if (!(source instanceof MeshStandardMaterial) || source.map || source.vertexColors) return;
  // Only repair the neutral export. Honor replacement textures or colored glass.
  const { r, g, b } = source.color;
  if (r !== g || g !== b) return;
  // Both the popup headlights and the fixed lamps reference LampCovers.002.
  // Only the fixed lenses have colored prisms and separate indicator sections.
  if (node.name === "LightLenses" && (Math.abs(r - .8) < .001 || r === 1) && /^LampCovers(\.\d+)?$/.test(source.name)) {
    return ae86LensMaterial(source);
  }
  const indices = node.geometry.index?.count;
  const popup = indices === 6684 && node.geometry.getAttribute("position")?.count === 1190;
  if (source.name === "Reflector.002" && (indices === 25764 || popup)) {
    const cup = source.clone();
    cup.color.setHex(popup ? 0x99a9b8 : 0x55565a);
    cup.metalness = popup ? .68 : .78;
    cup.roughness = popup ? .24 : .31;
    cup.transparent = false;
    cup.opacity = 1;
    cup.depthWrite = true;
    cup.userData.opticalInsert = true;
    return cup;
  }
}
