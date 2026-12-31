import type { MeshStandardMaterial } from "three";

export type SupraPanel = "flank" | "bonnet" | "hatch" | "bumper";

// Emberline is painted in the export's local coordinates, before a door,
// hood or detached part moves. The arch and the intake cut the artwork.
const flank = `
  float aft = -p.z;
  float rise = smoothstep(.12, .985, aft);
  float d = .388 + .055*aft + .162*rise - p.y;
  float span = min(.195, min(.219*(aft + .80), .235*(1.49 - aft)));
  float width = span * (1. - .59*smoothstep(.48,.97,aft));
  float blade = min(d,width-d);

  // A copper notch separates the lower charcoal tip from the long inlay.
  float heel = min(.035,.084*(aft+.62)) - abs(d - width - .049);
  heel = min(heel,.582 - aft + .89*(p.y - .29));
  float filament = min(.009,.12*span) - abs(d + .019);
  float line = min(d - .035, min(.092*(aft + .54), .20*(.53 - aft)) - (d-.035));
  float barb = min(.125 - d, d - .092);
  barb = min(barb,min(.19-aft+3.6*(d-.092), aft-.018-1.92*(d-.092)));
  line = max(filament,min(blade,max(line,barb)));
  vec3 ink = vec3(blade, heel, line);
  float surface = smoothstep(.594,.649,abs(p.x));
`;
// Paired painted shoulders echo the two tips on the sides. Leave a
// continuous copper strip down the middle of the bonnet and hatch.
const deck = `
  float t = p.z > 0. ? (1.58-p.z)/.94 : (p.z+1.58)/.33;
  float d = abs(p.x) - (.192 + .144*t);
  float span = min(.062, min(.09*t,.5*(1.-t)));
  float blade = span - abs(d);
  float line = min(.007,.15*span) - abs(d - span - .016);
  vec3 ink = vec3(blade, -1., line);
  float surface = 1.;
`;

export function shadeSupra98Paint(m: MeshStandardMaterial, panel: SupraPanel) {
  m.color.set("#ea510e");
  m.metalness = .32;
  m.roughness = .32;
  if (panel === "bumper") return;
  const key = m.customProgramCacheKey(), previous = m.onBeforeCompile;
  m.customProgramCacheKey = () => key + "|a80-emberline-" + panel;
  // Only the boot draw contains the wing. Its feet overlap the hatch in
  // space. Complete vertex islands 0..916 are the wing and 917..1049 the wiper.
  const hatch = panel === "hatch";
  const varying = "varying vec4 a80Panel;\n";
  m.onBeforeCompile = function (shader, renderer) {
    previous.call(this,shader,renderer);
    shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      a80Panel = vec4(position.x - .00683, position.yz, ${hatch ? "float(gl_VertexID < 1050)" : "0."});
    `);
    shader.fragmentShader = varying + shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      #ifndef AV_A80_SOLID
      {
        vec3 p = a80Panel.xyz;
        ${panel === "flank" ? flank : deck}
        vec3 aa = max(.60*fwidth(ink),vec3(.0007));
        vec3 coverage = surface * smoothstep(-aa,aa,ink);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.014,.024,.032),coverage.x);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.054,.090,.102),coverage.y);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.008,.65,.51),coverage.z);
      }
      #endif
    `);
    if (hatch) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", `
      if (a80Panel.w > .5) {
        diffuseColor.rgb = vec3(.022,.027,.034);
        metalnessFactor = .31;
        roughnessFactor = .38;
      }
      #include <normal_fragment_begin>
    `);
  };
}
