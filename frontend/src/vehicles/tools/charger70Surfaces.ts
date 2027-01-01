import { finishRegisteredAlloy } from "./fleetFinish.ts";
import { Mesh, MeshStandardMaterial, type Object3D, Vector3 } from "three";
import { sharedFleetRoughness } from "./fleetMaterialLibrary.ts";

// Contact patch half-widths measured on the rolling surface, inside the
// bulged sidewalls. Fade small features as soon as their pitch is subpixel.
const rubber = (halfTread: number) => `
  float radius = length(p.yz);
  float u = abs(p.x) / ${halfTread};
  float wall = 1.-smoothstep(.322,.344,radius);
  float channel = abs(abs(u-.45)-.22);
  float angular = atan(p.z,p.y)*58. + u*8.;
  float slots = smoothstep(.74,.96,cos(angular)) * (1.-smoothstep(.9,3.,fwidth(angular)));
  float grooves = (1.-smoothstep(.015,.048,channel)) * (1.-smoothstep(.05,.18,fwidth(u)));
  float cuts = max(grooves,slots*smoothstep(.17,.79,u));
  float rings = cos(radius*1310.)*(1.-smoothstep(.001,.003,fwidth(radius)));
  float bead = 1.-smoothstep(.001,.004,abs(abs(radius-.267)-.043));
  float rib = 1.-smoothstep(.001,.003,abs(abs(radius-.267)-.036));
  diffuseColor.rgb *= mix(2.08-1.75*cuts,.96+.08*rings+.56*bead-.38*rib,wall);
  roughnessFactor *= mix(.95+.08*cuts,.88+.03*rings-.12*bead,wall);
  // The rear-right tire slot also contains part of the inner metal barrel.
  if (radius < .193) {
    diffuseColor.rgb = vec3(.105,.111,.117);
    metalnessFactor = .68;
    roughnessFactor = .38;
  }`;

const finishes = {
  front: rubber(.108),
  rear: rubber(.121),
  rim: `
    float radius = length(p.yz);
    // The center, fasteners, five raised spokes and rolled lip share one
    // primitive with the recessed painted pockets and the brake disc.
    float spoke = smoothstep(.082,.092,p.x);
    float fastener = (1.-smoothstep(.068,.074,radius))*smoothstep(.066,.071,p.x);
    float cut = max(spoke,fastener)*smoothstep(.020,.023,radius);
    float rotor = (1.-smoothstep(.039,.043,p.x))*smoothstep(.076,.081,radius)
                  *(1.-smoothstep(.130,.137,radius));
    float grain = cos(radius*1530.) * (1.-smoothstep(.001,.003,fwidth(radius)));
    // Favor the selected pigment and baked occlusion over the shared
    // straight brushing so it doesn't crosshatch the turned finish.
    #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
      diffuseColor.rgb = mix(diffuseColor.rgb,diffuse*vColor.rgb*.89,.86);
    #endif
    diffuseColor.rgb *= mix(.15,1.41,cut)*(1.+.035*grain);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.147,.155,.163)*(1.+.12*grain),rotor);
    totalEmissiveRadiance *= .12+.88*cut+.10*rotor;
    metalnessFactor = mix(.48,.83,cut)+.18*rotor;
    roughnessFactor = mix(.42,.225,cut)+.022*grain-.07*rotor;`,
  // The atlas contains all four sealed beams, the amber markers, the rear
  // red strips and the plate bulb. Keep its real fluting on the glass heads.
  reflector: `
    float x = abs(p.x);
    float flute = cos(x*1430.)*(1.-smoothstep(.001,.004,fwidth(x)));
    if (p.z > 2.3 && p.y > -.17) {
      float beam = length(vec2(min(abs(x-.511),abs(x-.692)),p.y+.080));
      diffuseColor.rgb *= (.63+.14*flute) * (1.-.58*smoothstep(.048,.066,beam));
      metalnessFactor = .68;
      roughnessFactor = .23+.04*flute;
    } else if (p.z > 2. || p.y > .08) {
      vec3 tint = p.z > 2. ? vec3(.40,.058,.001) : vec3(.33,.001,.004);
      diffuseColor.rgb = tint * (.32+.66*diffuseColor.r);
      metalnessFactor = .34;
      roughnessFactor = .29;
    }`,
  lens: `
    vec2 uv = vec2(abs(p.x) > .80 ? p.z : p.x, p.y)*817.;
    vec2 stripe = cos(uv) * (1.-smoothstep(vec2(.65),vec2(3.),fwidth(uv)));
    diffuseColor.rgb *= .85+.28*stripe.x+.21*stripe.y+.20*stripe.x*stripe.y;
    roughnessFactor = .17+.044*stripe.x;`,
};

type Finish = keyof typeof finishes | "caliper" | "clip" | "backing";
const parts = new Map<string, [string, number, number, Finish, Vector3?]>([
  ["Interior_Geo_lodA003_4", ["GlassRed", 579, 615, "lens"]],
  ["Interior_Geo_lodA003_5", ["GlassAmber", 2050, 2250, "lens"]],
  ["Interior_Geo_lodA003_7", ["LightA", 4470, 4866, "reflector"]],
  // The registration is a separate child of the first plate mesh.
  ["Interior_Geo_lodA003_9", ["LicensePlateDefaultA", 1868, 1977, "backing"]],
  ["Interior_Geo_lodA003_10", ["ManufacturerPlateA", 162, 186, "backing"]],
]);
const wheelName = "Combined3DWheel_3DWheel_front_L_Instance1_Src";
for (const [id, vertices, indices, rimVertices, rimIndices] of [
  [4011, 2860, 4632, 11661, 15327], [4009, 2835, 4644, 11698, 15282],
  [4012, 3067, 4470, 11601, 15183], [4010, 3413, 5196, 11238, 14412],
]) {
  const wheel = wheelName + id;
  // Match the one-degree camber baked into the socket rig. Both rear
  // spoke faces are recessed a further 12 mm relative to the front pair.
  const front = id === 4011 || id === 4009, left = id === 4011 || id === 4012;
  const angle = (front ? 1 : -1) * Math.PI / 180;
  const axle = new Vector3((left ? -1 : 1) * Math.cos(angle), Math.sin(angle), 0);
  parts.set(wheel, ["Wheel1A", vertices, indices, front ? "front" : "rear", axle]);
  parts.set(wheel + "_1", ["rim", rimVertices, rimIndices, "rim", axle.clone().setZ(front ? 0 : .012)]);
}

for (const [id, vertices, indices, bodyVertices, bodyIndices] of [
  [4007, 104, 120, 632, 714], [4005, 100, 120, 654, 714],
  [4008, 80, 90, 577, 645], [4006, 74, 90, 571, 645],
]) {
  parts.set(wheelName + id, ["CaliperGloss", vertices, indices, "clip"]);
  parts.set(wheelName + id + "_1", ["CaliperGloss", bodyVertices, bodyIndices, "caliper"]);
}

function finish(source: MeshStandardMaterial, role: Finish, axle?: Vector3) {
  const m = source.clone();
  m.userData.chargerFinish = role === "clip" ? "caliper" : role;
  if (role === "clip") {
    m.vertexColors = false;
    m.color.setHex(0xaaa9a4);
    m.metalness = .74;
    m.roughness = .33;
    return m;
  }
  if (role === "caliper" || role === "backing") {
    // The magenta donor plate can bleed around rounded registration corners.
    m.vertexColors = false;
    m.map = null;
    m.color.setHex(role === "caliper" ? 0x777775 : 0x25292e);
    m.metalness = .59;
    m.roughness = .42;
    return m;
  }
  if (role === "front" || role === "rear") {
    // The donor lettering is baked into both channels on the tire atlas.
    m.map = m.normalMap = null;
    m.roughnessMap = sharedFleetRoughness("rubber-micrograin");
    m.color.setHex(0x292b2d);
    m.roughness = .96;
    m.metalness = 0;
  } else if (role === "rim") {
    m.color.setHex(0xb8bfc5);
  } else if (role === "lens") {
    m.userData.opticalCover = true;
    m.color.setHex(m.name === "GlassRed" ? 0x9f0710 : 0xad4d04);
    m.vertexColors = false;
    m.transparent = true;
    m.depthWrite = false;
    m.opacity = .46;
    m.metalness = .03;
  } else {
    m.userData.opticalInsert = true;
  }
  // The garage already applies the shared alloy shader. Run it once in
  // either path before masking its reflections on the disc and painted areas.
  const sourceKey = source.customProgramCacheKey();
  m.onBeforeCompile = source.onBeforeCompile;
  m.customProgramCacheKey = () => sourceKey;
  if (role === "rim") finishRegisteredAlloy(m);
  const prior = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => key + "|charger70-" + role;
  m.onBeforeCompile = function (shader, renderer) {
    prior.call(this, shader, renderer);
    if (axle) shader.uniforms.chargerAxle = { value: axle };
    const point = axle ? `
      chargerPoint = vec3(dot(position.xy,chargerAxle.xy)+chargerAxle.z,
        dot(position.xy,vec2(-chargerAxle.y,chargerAxle.x))*sign(chargerAxle.x),position.z);`
      : "chargerPoint = position;";
    shader.vertexShader = (axle ? "uniform vec3 chargerAxle;\n" : "") +
      "varying vec3 chargerPoint;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\n" + point);
    shader.fragmentShader = "varying vec3 chargerPoint;\n" + shader.fragmentShader.replace(
      "#include <lights_physical_fragment>", `
        {
          vec3 p = chargerPoint;
          ${finishes[role]}
        }
        #include <lights_physical_fragment>`);
  };
  return m;
}

export function fitCharger70Surfaces(model: string, root: Object3D, carriers: readonly (Object3D | null)[] = []) {
  if (model !== "charger70") return;
  const originals = new Map<Mesh, MeshStandardMaterial>();
  const copies = new Map<string, MeshStandardMaterial>();
  for (const group of [root, ...carriers]) group?.traverse(mesh => {
    if (!(mesh instanceof Mesh) || originals.has(mesh)) return;
    const part = parts.get(mesh.name), source = mesh.material;
    if (!part || !(source instanceof MeshStandardMaterial) || source.name !== part[0] ||
        source.userData.chargerFinish || mesh.geometry.attributes.position?.count !== part[1] ||
        mesh.geometry.index?.count !== part[2]) return;
    const key = source.uuid + (part[4] ? mesh.name : part[3]);
    if (!copies.has(key)) copies.set(key, finish(source, part[3], part[4]));
    originals.set(mesh, source);
    mesh.material = copies.get(key)!;
  });
  return () => {
    for (const [mesh, source] of originals) mesh.material = source;
    for (const m of copies.values()) m.dispose();
    originals.clear();
    copies.clear();
  };
}
