import {
  DataTexture, ShaderChunk, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial,
  RepeatWrapping, Vector4, type BufferGeometry, type Object3D,
} from "three";
import { clearLamp, machineAlloy } from "./fleetFinish.ts";
import { shadeSupra98Paint, type SupraPanel } from "./supra98Paint.ts";
import { sharedFleetRoughness } from "./fleetMaterialLibrary.ts";
import { fitSupra98Texture } from "./supra98Materials.ts";
import { shadeSupra98Gauges, watchSupra98Cluster } from "./supra98Gauges.ts";

// Both the garage and driving rig mount the light controller independently
// of the material copies. The same car may be prepared in either order.
type Circuit = { power: Vector4; fitted: boolean; overlay?: BufferGeometry };
const circuits = new WeakMap<Object3D, Circuit>();
function circuit(root: Object3D) {
  let c = circuits.get(root);
  if (!c) {
    c = { power: new Vector4(0, 0, 0, 0), fitted: false };
    circuits.set(root, c);
  }
  return c;
}

// When the original four lamp inserts are present use their physical bowls.
// Keep the generic overlay for partial exports, including lamp diagnostics.
export function bindSupra98Lights(root: Object3D, overlay: BufferGeometry) {
  const c = circuit(root);
  c.overlay = overlay;
  if (c.fitted) overlay.setDrawRange(0, 0);
  return {
    power: c.power,
    dispose() {
      if (c.overlay !== overlay) return;
      c.overlay = undefined;
      c.power.set(0, 0, 0, 0);
    },
  };
}

// The 1998 export contains UVs but no images. Tile a small prismatic
// reflector in metres. Never sample the nearly constant cover UVs.
let prisms: DataTexture | undefined;
function prismTile() {
  if (prisms) return prisms;
  const bytes = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; ++i) {
    const u = (i % 64) * Math.PI / 8, v = (i >> 6) * Math.PI / 8;
    const facet = Math.cos(u + v) * Math.cos(u - v);
    const shade = 148 + 68 * facet + 37 * Math.cos(v);
    bytes.set([shade, shade, shade, 255], 4 * i);
  }
  prisms = new DataTexture(bytes, 64, 64);
  prisms.name = "A80 prismatic reflector";
  prisms.wrapS = prisms.wrapT = RepeatWrapping;
  prisms.magFilter = LinearFilter;
  prisms.minFilter = LinearMipmapLinearFilter;
  prisms.generateMipmaps = true;
  prisms.needsUpdate = true;
  return prisms;
}

// UV islands correspond to the exported optical dishes, rather than a
// rectangle projected onto the outside lens. +X is the driver's left.
const inserts = {
  head: `
    bool projector = st.x > .40 && st.x < .48 && st.y > .65 && st.y < .75;
    bool high = st.x < .28 && st.y < .26;
    bool bulb = st.x > .57 && st.x < .66 && st.y < .105;
    bool ring = st.x > .81 && st.y < .45;
    bool low = projector && p.z > 1.63;
    // Both small projectors reuse one UV island. Only the middle one
    // carries the dipped beam. The larger inner bowl is the main beam.
    if (projector) {
      float r = length((st - vec2(.44,.70)) * vec2(27.,31.));
      float rim = smoothstep(.67,.88,r) * (1. - smoothstep(.88,1.02,r));
      float core = exp(-4.5 * r*r);
      diffuseColor.rgb = mix(vec3(.049,.092,.145), vec3(.34,.52,.68), .64*core + .72*rim);
      roughnessFactor = .14;
      metalnessFactor = .24;
      if (low && power.x > .5)
        totalEmissiveRadiance += vec3(.96,.98,1.) * (6.*core + (.56 + 1.35*rim)*prism);
    } else if (high || bulb) {
      float r = length((st - vec2(.146,.135)) * 8.);
      diffuseColor.rgb = vec3(.68,.73,.78) * prism;
      roughnessFactor = .22;
      if (power.x > 1.5)
        totalEmissiveRadiance += vec3(1.,.95,.88) * (bulb ? 5. : (1.2 + 4.*exp(-4.*r*r))*prism);
    } else {
      diffuseColor.rgb = ring ? vec3(.51,.56,.61) : vec3(.036,.043,.052);
      metalnessFactor = ring ? .79 : .08;
      roughnessFactor = ring ? .22 : .38;
    }`,
  tail: `
    bool amber = st.y > .78 && st.x < .21;
    bool clearCell = st.y > .78 && st.x > .79;
    bool stop = st.x > .61 && st.y < .20 && abs(p.x - .00683) > .24;
    if (amber || clearCell || stop) {
      vec2 center = amber ? vec2(.118,.88) : (clearCell ? vec2(.89,.87) : vec2(.712,.11));
      float r = length(st - center) * 11.;
      float annulus = smoothstep(.42,.66,r) * (1. - smoothstep(.78,.98,r));
      vec3 pigment = amber ? vec3(1.,.225,.006) : (clearCell ? vec3(.66,.75,.83) : vec3(.63,.003,.007));
      diffuseColor.rgb = pigment * prism * (.52 + .48*annulus);
      // The running lamps outline the two red dishes. Braking fills both
      // centres without tinting the clear cell or suppressing a turn.
      float strength = 0.;
      if (stop && power.x > .5) strength = .14 + .72*annulus;
      if (stop && power.y > .5) strength = 1.85 + 2.15*exp(-3.*r*r);
      if (amber && flash) strength = 2.6;
      totalEmissiveRadiance += pigment * prism * strength;
    } else {
      diffuseColor.rgb = vec3(.015,.017,.021);
    }`,
  signal: `
    vec3 amber = vec3(1.,.205,.002);
    diffuseColor.rgb = amber * prism;
    totalEmissiveRadiance += amber * prism * (flash ? 2.4 : (power.x > .5 ? .32 : 0.));`,
  marker: `
    diffuseColor.rgb = vec3(.37,.002,.006) * prism;
    if (power.x > .5) totalEmissiveRadiance += diffuseColor.rgb * 1.05;`,
  stop: `
    diffuseColor.rgb = vec3(.62,.003,.007) * prism;
    if (power.y > .5) totalEmissiveRadiance += diffuseColor.rgb * 2.25;`,
};

const wheelAxis = `
  vec2 hub = p.yz - vec2(.23123, p.z > 0. ? 1.0936 : -.9558);
  float radial = length(hub);
  float face = abs(p.x-.008) - .596;`;

const finishes = {
  ...inserts,
  cabin: `
    float x = abs(p.x - .00683);
    bool bucket = x > .093 && x < .512 && p.z < .108 && p.z > -.477 && p.y < .899 && p.y > .196;
    bool bench = p.z < -.72 && p.z > -1.06 && x < .435 && p.y < .738 && p.y > .238;
    if (bucket || bench) {
      float lateral = abs(x - (bucket ? .305 : .260));
      float panel = 1. - smoothstep(.095,.111,lateral);
      float piping = 1. - smoothstep(.00045,.0013 + fwidth(lateral), abs(lateral - .113));
      float thread = smoothstep(.44,.58,fract((p.y + p.z) * 69.));
      vec2 holes = vec2(x, p.y + .78*p.z) * 185.;
      vec2 pixel = fwidth(holes);
      holes.x += .5 * mod(floor(holes.y), 2.);
      float perforation = (1.-smoothstep(.10,.27,length(fract(holes)-.5)))
        * (1.-smoothstep(.24,.76,max(pixel.x,pixel.y)));
      vec3 fabric = mix(vec3(.047,.054,.066),vec3(.128,.156,.177),panel);
      fabric *= 1. - .62*panel*perforation;
      diffuseColor.rgb *= mix(fabric,vec3(.39,.47,.49),piping * (.20+.80*thread));
    } else {
      diffuseColor.rgb = mix(vec3(.86),diffuseColor.rgb,.17);
      bool fascia = p.z > .18 && p.y > .51 && p.y < .655;
      diffuseColor.rgb *= fascia ? vec3(.026,.031,.040) :
        (p.y > .614 ? vec3(.044,.052,.061) : vec3(.034,.038,.043));
    }
    roughnessFactor = .71;
    // A80_INSTRUMENTS
  `,
  liner: `
    float band = smoothstep(.41,.445,p.y) * (1.-smoothstep(.555,.57,p.y));
    diffuseColor.rgb = mix(vec3(.86),diffuseColor.rgb,.33) * mix(vec3(.042,.047,.053),vec3(.10,.125,.14),band);
    roughnessFactor = .72;
  `,
  steering: `
    float radius = length(p.xy-vec2(-.26645,.619));
    bool spoke = radius < .116 && radius > .070 && p.y < .646;
    bool index = p.y > .738 && abs(p.x+.26645) < .005;
    diffuseColor.rgb = spoke ? vec3(.14,.162,.176) :
      (index ? vec3(.62,.125,.032) : mix(vec3(.85),diffuseColor.rgb,.28) * vec3(.029,.034,.039));
    metalnessFactor = spoke ? .54 : .03;
    roughnessFactor = spoke ? .34 : .62;
  `,
  rubber: wheelAxis + `
    // Four circumferential water channels and swept cuts on the tread.
    // Fade the fine cuts out at distance to avoid wheel shimmer.
    float width = abs(face);
    float track = abs(width - .037);
    float groove = 1. - smoothstep(.002,.004 + fwidth(width), abs(track-.018));
    float angle = atan(hub.x, hub.y);
    float phase = angle*48. + width*78.;
    float slit = smoothstep(.80,.97,cos(phase)) * smoothstep(.025,.076,width);
    float wall = smoothstep(.078,.094,width);
    float rings = cos(radial*1850.) * (1.-smoothstep(.001,.003,fwidth(radial)));
    float fade = 1.-smoothstep(.55,2.8,fwidth(phase));
    diffuseColor.rgb *= mix(1.12-.83*max(groove,slit*fade),.82+.10*rings,wall);
    roughnessFactor = mix(.84+.09*groove,.71+.035*rings,wall);`,
  rim: wheelAxis + `
    float lip = smoothstep(.170,.184,radial);
    float brushed = cos(radial*2850.) * (1.-smoothstep(.0006,.002,fwidth(radial)));
    float front = smoothstep(.053,.090,face);
    diffuseColor.rgb *= (.24+.76*front) * (1.+.1*brushed+.28*lip);
    roughnessFactor = mix(.41,.26,front) + .035*brushed;
    totalEmissiveRadiance += diffuseColor.rgb * (.06+.13*lip);`,
  exhaust: `
    // The rolled lip and bore share a UV strip. Use the opening's
    // radius to keep the finish fixed as the viewer orbits.
    float radius = length(p.xy - vec2(.437,.225));
    bool shell = st.x > .835 || (st.x > .8 && p.z < -1.699 && radius > .029);
    bool bore = !shell && (st.x > .8 || radius < .039);
    float tool = cos(p.z*2300.) * (1.-smoothstep(.0008,.003,fwidth(p.z)));
    diffuseColor.rgb = bore ? vec3(.007,.006,.006) : (shell ? vec3(.61,.64,.68) : vec3(.19,.21,.23)) * (1.+.08*tool);
    metalnessFactor = bore ? .13 : .84;
    roughnessFactor = bore ? .86 : (shell ? .24 : .42);`,
};
type Finish = keyof typeof finishes | "cover" | "trim" | "lug" | "rotor" | SupraPanel;
const light = "Toyota_Supra_Light_2", glass = "wigeon_glass";
const cabin = "Toyota_Supra_Interior";
const parts = new Map<string, [string, number, number, Finish]>([
  ["int", [cabin, 62071, 310464, "cabin"]],
  ["door_lf_ok001", [cabin, 461, 1077, "liner"]],
  ["door_rf_ok001", [cabin, 458, 1077, "liner"]],
  ["stiv_r34_steering_wheel", [cabin, 959, 3828, "steering"]],
  ["body002_3", ["wigeon", 6373, 20889, "flank"]],
  ["door_lf_ok001_3", ["wigeon", 1305, 4527, "flank"]],
  ["door_rf_ok001_3", ["wigeon", 1305, 4527, "flank"]],
  ["bumper_f0001_3", ["wigeon", 1841, 7965, "bumper"]],
  ["bumper_r0001_3", ["wigeon", 953, 4104, "bumper"]],
  ["bonnet_ok001_1", ["wigeon", 964, 3222, "bonnet"]],
  ["boot_ok001_2", ["wigeon", 1935, 7293, "hatch"]],
  ["head_light001", ["plastic", 249, 717, "trim"]],
  ["tail_lights0001", ["plastic", 432, 1170, "trim"]],
  ["head_light001_1", [light, 2172, 7470, "head"]],
  ["tail_lights0001_2", [light, 3214, 6366, "tail"]],
  ["bumper_f0001_2", [light, 191, 330, "signal"]],
  ["body002_2", [light, 90, 162, "marker"]],
  ["boot_ok001_3", ["frontstpd1j.0", 26, 78, "stop"]],
  ["tail_lights0001_1", [glass, 348, 1722, "cover"]],
  ["bumper_f0001_1", [glass, 462, 1314, "cover"]],
  ["body002_1", [glass, 381, 1206, "cover"]],
  ["bumper_r0001_1", ["mirror.001", 824, 2514, "exhaust"]],
]);
for (const wheel of ["wheel004", "wheel005", "wheel006", "wheel007"]) {
  parts.set(wheel, ["wheel.0", 1200, 4824, "rubber"]);
  parts.set(wheel + "_1", ["wheel.1", 4671, 12354, "rim"]);
  parts.set(wheel + "_2", ["wheel.2", 1100, 3660, "lug"]);
  parts.set(wheel + "_3", ["wheel.3", 115, 315, "rotor"]);
}

// Return some incident headlight energy toward the source. Use the spotlight
// after attenuation, cookie and shadows, without lighting up in the dark.
function withReflector(fragment: string) {
  const lights = ShaderChunk.lights_fragment_begin;
  const spot = lights.indexOf("getSpotLightInfo(");
  if (spot < 0) return fragment;
  const block = lights.slice(0, spot) + lights.slice(spot).replace("RE_Direct(", `
    reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color
      * max(0.,dot(geometryNormal, directLight.direction))
      * (1.9 * smoothstep(.955, .998, dot(geometryViewDir, directLight.direction)));
    RE_Direct(`);
  return fragment.replace("#include <lights_fragment_begin>", block);
}

function shade(m: MeshStandardMaterial, role: Finish, c: Circuit, cluster: { value: boolean }) {
  if (role === "cover") {
    clearLamp(m);
    m.color.setHex(0x59616a);
    m.opacity = .12;
    return;
  }
  m.transparent = false;
  m.depthWrite = true;
  m.opacity = 1;
  if (role === "flank" || role === "bonnet" || role === "hatch" || role === "bumper")
    return shadeSupra98Paint(m, role);
  if (role === "trim") {
    m.color.setHex(0x161a1d);
    m.metalness = .08;
    m.roughness = .54;
    return;
  }
  const upholstery = role === "cabin" || role === "liner" || role === "steering";
  const rolling = role === "rubber" || role === "rim";
  if (rolling) fitSupra98Texture(m, role);
  if (upholstery) {
    fitSupra98Texture(m, "cabin");
    m.color.setHex(0xffffff);
    m.metalness = 0;
    m.roughness = .71;
  } else if (role === "rubber") {
    m.roughnessMap = sharedFleetRoughness("rubber-micrograin");
    m.color.setHex(0x36383b);
    m.metalness = 0;
  } else if (role === "exhaust" || role === "rim" || role === "rotor" || role === "lug") {
    m.roughnessMap = sharedFleetRoughness("brushed-alloy");
    m.color.setHex(role === "rotor" ? 0x727982 : role === "lug" ? 0x525e69 : role === "rim" ? 0xced6df : 0xa9b3bf);
    m.roughness = role === "rotor" ? .46 : .31;
    m.metalness = .80;
    if (role === "lug" || role === "rotor") return machineAlloy(m);
  } else {
    m.map = prismTile();
    m.roughness = .26;
    m.metalness = role === "head" ? .79 : .26;
    m.userData.opticalInsert = true;
  }
  const key = m.customProgramCacheKey();
  // The original cabin UVs collapse to swatches. Project in donor space
  // so neither wheel rotation nor a scale change slides the texture.
  const surfaceUV = rolling
    ? "vec2(.5) + (position.yz - vec2(.23123, position.z > 0. ? 1.0936 : -.9558)) / .512"
    : role === "liner" ? "position.zy * 29." : "(position.xy + vec2(.31,.64) * position.z) * 26.";
  m.customProgramCacheKey = () => key + "|a80-" + role + "-v3";
  m.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 a80Pos; varying vec2 a80UV;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n a80Pos = position; a80UV = uv;");
    if (rolling || upholstery) shader.vertexShader = shader.vertexShader.replace("#include <uv_vertex>",
      "#include <uv_vertex>\n vMapUv = vNormalMapUv = " + surfaceUV + ";");
    shader.uniforms.a80Power = { value: c.power };
    if (role in inserts) shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "");
    shader.fragmentShader = "varying vec3 a80Pos; varying vec2 a80UV; uniform vec4 a80Power;\n" +
      shader.fragmentShader.replace("#include <lights_physical_fragment>", `
        {
          vec3 p = a80Pos;
          vec2 st = a80UV;
          ${role in inserts ? `
            vec4 power = a80Power;
            bool flash = (p.x > 0. ? power.z : power.w) > 1.5;
            vec2 faceUV = vec2(abs(p.x) > .60 ? p.z : p.x, p.y);
            float prism = .31 + .99*texture2D(map, faceUV*37.).r;
          ` : ""}
          ${finishes[role]}
        }
        #include <lights_physical_fragment>`);
    if (role === "cabin") shadeSupra98Gauges(shader, cluster);
    if (role === "marker" || role === "signal") shader.fragmentShader = withReflector(shader.fragmentShader);
  };
}

export function fitSupra98Surfaces(...roots: Object3D[]) {
  if (!roots.length) return;
  const c = circuit(roots[0]);
  const originals = new Map<Mesh, MeshStandardMaterial>();
  const cluster = { value: false };
  const copies = new Map<Finish, MeshStandardMaterial>();
  for (const root of roots) root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || originals.has(mesh)) return;
    const part = parts.get(mesh.name), source = mesh.material;
    if (!part || !(source instanceof MeshStandardMaterial) || source.name !== part[0] ||
        source.map || source.vertexColors || source.normalMap || source.alphaMap || source.alphaTest ||
        source.emissiveMap || source.bumpMap || source.metalnessMap || source.roughnessMap || source.aoMap ||
        mesh.geometry.attributes.position?.count !== part[1] || mesh.geometry.index?.count !== part[2] ||
        mesh.geometry.attributes.uv?.count !== part[1]) return;
    // Only fit the archive's repaired placeholder. Preserve authored colours.
    if (source.name === "wigeon" && source.color.getHex() !== 0xc41b24) return;
    if (source.name === cabin && ![0x34353b, 0xe7e7e7].includes(source.color.getHex())) return;
    const role = part[3];
    if (!copies.has(role)) {
      const copy = source.clone();
      shade(copy, role, c, cluster);
      copies.set(role, copy);
    }
    originals.set(mesh, source);
    mesh.material = copies.get(role)!;
  });
  const stop = copies.has("cabin") ? watchSupra98Cluster(roots[0], cluster) : undefined;
  c.fitted = copies.has("head") && copies.has("tail") && copies.has("signal") && copies.has("stop");
  if (c.fitted) c.overlay?.setDrawRange(0, 0);
  return () => {
    stop?.();
    c.fitted = false;
    c.overlay?.setDrawRange(0, Infinity);
    for (const [mesh, material] of originals) mesh.material = material;
    for (const m of copies.values()) m.dispose();
    originals.clear();
    copies.clear();
  };
}
