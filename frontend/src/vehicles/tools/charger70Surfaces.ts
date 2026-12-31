import { finishRegisteredAlloy } from "./fleetFinish.ts";
import { Mesh, MeshStandardMaterial, type Object3D } from "three";
import { sharedFleetRoughness } from "./fleetMaterialLibrary.ts";

// This export spins each staggered wheel about local X. Texture coordinates
// in metres stay on the wheel when steering, rolling or moving the carrier.
const rubber = (width: number) => `
  float radius = length(p.yz);
  float u = abs(p.x) / ${width};
  float wall = smoothstep(.76,.94,u);
  float channel = abs(abs(u-.36)-.18);
  float angular = atan(p.z, p.y)*58. + u*9.;
  float slots = smoothstep(.78,.98,cos(angular)) * (1.-smoothstep(.65,3.,fwidth(angular)));
  float grooves = (1.-smoothstep(.014,.04,channel)) * (1.-smoothstep(.05,.20,fwidth(u)));
  float cuts = max(grooves,slots*smoothstep(.24,.72,u));
  float rings = cos(radius*1640.)*(1.-smoothstep(.001,.004,fwidth(radius)));
  float bead = 1.-smoothstep(.001,.004,abs(abs(radius-.267)-.043));
  diffuseColor.rgb *= mix(1.22-.90*cuts,.82+.09*rings+.48*bead,wall);
  roughnessFactor *= mix(.94+.06*cuts,.83+.04*rings-.08*bead,wall);`;

const finishes = {
  front: rubber(.140),
  rear: rubber(.175),
  rim: `
    float radius = length(p.yz);
    float face = smoothstep(.029,.075,abs(p.x));
    float cut = max(smoothstep(.173,.196,radius),1.-smoothstep(.052,.062,radius));
    float grain = cos(radius*2590.) * (1.-smoothstep(.0008,.002,fwidth(radius)));
    diffuseColor.rgb *= mix(.24,1.32,cut) * (.22+.78*face) * (1.+.11*grain);
    roughnessFactor = mix(.40,.22,cut) + .046*grain + .12*(1.-face);`,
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

type Finish = keyof typeof finishes | "caliper" | "backing";
const parts = new Map<string, [string, number, number, Finish]>([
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
  parts.set(wheel, ["Wheel1A", vertices, indices, id === 4011 || id === 4009 ? "front" : "rear"]);
  parts.set(wheel + "_1", ["rim", rimVertices, rimIndices, "rim"]);
}

for (const [id, vertices, indices, bodyVertices, bodyIndices] of [
  [4007, 104, 120, 632, 714], [4005, 100, 120, 654, 714],
  [4008, 80, 90, 577, 645], [4006, 74, 90, 571, 645],
]) {
  parts.set(wheelName + id, ["CaliperGloss", vertices, indices, "caliper"]);
  parts.set(wheelName + id + "_1", ["CaliperGloss", bodyVertices, bodyIndices, "caliper"]);
}

function finish(source: MeshStandardMaterial, role: Finish) {
  const m = source.clone();
  m.userData.chargerFinish = role;
  if (role === "caliper" || role === "backing") {
    // The magenta donor plate can bleed around rounded registration corners.
    m.vertexColors = false;
    m.map = null;
    m.color.setHex(role === "caliper" ? 0x596169 : 0x25292e);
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
    m.metalness = .84;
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
  const prior = source.onBeforeCompile, key = source.customProgramCacheKey();
  m.customProgramCacheKey = () => key + "|charger70-" + role;
  m.onBeforeCompile = function (shader, renderer) {
    prior.call(this, shader, renderer);
    shader.vertexShader = "varying vec3 chargerPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n chargerPoint = position;");
    shader.fragmentShader = "varying vec3 chargerPoint;\n" + shader.fragmentShader.replace(
      "#include <lights_physical_fragment>", `
        {
          vec3 p = chargerPoint;
          ${finishes[role]}
        }
        #include <lights_physical_fragment>`);
  };
  if (role === "rim") finishRegisteredAlloy(m);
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
    const key = source.uuid + part[3];
    if (!copies.has(key)) copies.set(key, finish(source, part[3]));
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
