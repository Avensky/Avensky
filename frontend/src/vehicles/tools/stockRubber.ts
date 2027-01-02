import { Color, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3, Vector4, type BufferGeometry, type Object3D } from "three";
import { acquireTireMaps, TIRE_COLOR } from "../cosmetics/tireSurface.ts";
import { atlasSlots, matchesWheel, workWheelName } from "./workWheelSlots.ts";

type Maps = ReturnType<typeof acquireTireMaps>;
type Fit = { origin: Vector4; axle: Vector4; bead: number };
const profiles = new WeakMap<BufferGeometry, Fit | null>();
const workProfiles = new WeakMap<BufferGeometry, Fit | null>();
const coated = new WeakSet<MeshStandardMaterial>();

// Derive the axle once, in geometry space. Authored UVs can span the whole
// vehicle atlas, and a wheel may rotate or share geometry with other corners.
function profile(g: BufferGeometry, work: boolean): Fit | undefined {
  const cache = work ? workProfiles : profiles;
  if (cache.has(g)) return cache.get(g) ?? undefined;
  cache.set(g, null);
  const p = g.getAttribute("position");
  if (!p || p.count < 48) return;
  if (!g.boundingBox) g.computeBoundingBox();
  const box = g.boundingBox!;
  const c = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3()).toArray();
  const [a,b,d] = [0,1,2].sort((i,j) => size[i] - size[j]);
  const diameter = size[d], radius = diameter / 2;
  if (!(diameter > 0 && size[a] > diameter * .095 && size[a] < diameter * .73 && size[b] > diameter * .94)) return;
  // A circular bounding box alone also matches square or fused meshes.
  const v = new Vector3();
  let min = 1, outer = 0, samples = 0;
  // Split axles share the original position buffer. Only this wheel's
  // index range belongs to its bounds (including the packed GT-R).
  const n = g.index?.count ?? p.count;
  for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 256))) {
    v.fromBufferAttribute(p,g.index?.getX(i) ?? i).sub(c);
    const r = Math.hypot(v.getComponent(b),v.getComponent(d)) / radius;
    if (!(r <= 1.07)) return;
    min = Math.min(min,r);
    if (r >= .925) outer++;
    samples++;
  }
  if (outer < .025 * samples) return;
  const axle = new Vector4(0,0,0,size[a] / 2).setComponent(a,1);
  if (work) {
    // The hub cap can stick out past the rubber on either side. Measure
    // the two tread shoulders from the outer ring, ignoring the cap.
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(p, g.index?.getX(i) ?? i);
      if (Math.hypot(v.getComponent(b) - c.getComponent(b), v.getComponent(d) - c.getComponent(d)) < .96 * radius) continue;
      low = Math.min(low, v.getComponent(a));
      high = Math.max(high, v.getComponent(a));
    }
    if (!(high - low > size[a] * .5)) return;
    c.setComponent(a, (low + high) / 2);
    axle.w = (high - low) / 2;
  }
  const fit = { origin: new Vector4(c.x,c.y,c.z,radius), axle, bead: Math.min(.88,min) };
  cache.set(g,fit);
  return fit;
}

function pattern(id: string) {
  if (id === "stage-heavy-truck-02" || id === "stage-heavy-truck-03" || id === "stage-garbage-truck") return "semi";
  if (/trophy|baja|trx|tactical|wrangler|strand-rescue/.test(id)) return "mud";
  if (/tacoma|f-?[14]50|sierra|silverado|raptor|colorado|land-?cruiser|lightbody|logistics/.test(id)) return "at";
  if (/ambulance|s730|wrecker|granvia|cx30|van|valley/.test(id)) return "tour";
  if (/ae86|corvette|supra|skyline|gr86|wrx|gtr|spoon/.test(id)) return "sport";
  return "street";
}

// Some donors use opaque atlas names. Require their measured tire slots,
// rather than guessing from a dark material or a round silhouette.
function slot(id: string, mesh: Mesh, name: string) {
  const v = mesh.geometry.attributes.position?.count;
  const n = mesh.geometry.index?.count;
  const part = mesh.name;
  // Spec C remains addressable by review links. The two annuli belong
  // to different primitives, with the rim and caliper on separate slots.
  if (id === "review-wrx-sti-spec-c") {
    if (/^x0_tyre_[fb][lr]_1$/.test(part) && name === "mat_11" && v === 160 && n === 540) return "face";
    if (/^x0_tyre_[fb][lr]_2$/.test(part) && name === "mat_12" && v === 123 && n === 480) return "strip";
  }
  if (id === "stage-silverado-ambulance" && /^wheel_[lr][bf]$/.test(mesh.parent?.name ?? "")) {
    if (/^Material_5[13]$/.test(name) && v === 104 && n === 312) return "dual-strip";
    if (/^Material_5[57]$/.test(name) && v === 52 && n === 156) return "strip";
    if (/^Material_5[02]$/.test(name) && v === 1837 && n === 4674 ||
      name === "Material_56" && v === 1276 && n === 3114 ||
      name === "Material_54" && v === 1249 && n === 3114) return "face";
  }
  if (/^review-miata-mx5-(mx5|base)$/.test(id) && name === "Scene_-_Root.002" &&
    /^Object_400[1-4]_Scene_-_Root002_0$/.test(part) && v === 6491 && n === 37311) return "tire";
  if (id === "review-sierra-2500-hd-double-cab" && name === "Material.003" &&
    /^wheel_[FB][LR]_tires001$/.test(part) && v === 476 && n === 2688) return "tire";
  if (id === "review-wrangler-adventure-rubicon" && /^wheel_01_diff\.(002|005|009|011)$/.test(name) &&
    /^wheel_lfchild001_wheel_01_diff002_0(?:00[1-3])?$/.test(part) && v === 10864 && n === 21870) return "tire";
  if (id === "review-f450-platinum" && /^Rubber_Rear_(Left|Right)$/.test(part) && v === 1234 && n === 7104) return "dual";
  if (id === "review-s730-2016" && /^Wheel_B[LR]_tire$/.test(part) && (n === 54510 || n === 54615)) return "scania";
  if (id === "stage-semi-truck-white-trailer" && name === "TR2x_027_tire" && v === 17728 && n === 12960) return "dual";
  if (/tyre|tire|pneu|sidewall|tread|^rubber$|^hdunlop$/i.test(name)) return "tire";
  if (/^(charger70|timecar|review-land-cruiser-lc300-vxr|review-supra-jza80-(bomex|varis|versus))$/.test(id)
    && /wheel[13]a?_material|^wheel1a$|^wheel$/i.test(name)) return id === "timecar" ? "timecar" : "mixed";
  if (workWheelName.test(part) && Object.hasOwn(atlasSlots, id) && atlasSlots[id].some(rule => matchesWheel(mesh, rule))) {
    if (id === "stage-heavy-truck-01") return "mixed";
    if (id === "stage-van" || id === "stage-heavy-truck-02" || id === "stage-heavy-truck-03" || id === "stage-garbage-truck") return "work";
  }
}

const header = `
varying vec3 rubberPos;
varying vec3 rubberArc;
`;
const fragment = `
uniform sampler2D treadColor, treadNormal, treadRough;
uniform sampler2D wallColor, wallNormal, wallRough;
uniform vec3 rubberColor, rubberScale;
uniform vec2 rubberLayout;
`;
const surface = `
float rubberR = length(rubberPos.yz);
float rubberU = atan(rubberPos.z, rubberPos.y + 1e-7) * 0.159154943 + .5;
float tireMask = smoothstep(rubberScale.z, rubberScale.z+.015, rubberR);
float rubberTx = (rubberPos.x - sign(rubberPos.x)*rubberLayout.x)/(1.-rubberLayout.x);
float rubberShoulder = smoothstep(.80, .97, abs(rubberTx));
float rubberSide = max(rubberShoulder, 1. - smoothstep(.94,.987,rubberR));
if (rubberLayout.y > 0.) rubberSide = 0.;
if (rubberLayout.y < 0.) rubberSide = 1.;
vec2 treadUV = vec2(clamp(.5 + rubberTx * (rubberLayout.y > 0. ? .5 : .595), .002, .998), rubberU * rubberScale.x);
vec2 wallUV = vec2(rubberU * rubberScale.y, clamp((rubberR-rubberScale.z)/(.985-rubberScale.z),.002,.998));
vec3 rubberCompound = mix(texture2D(treadColor,treadUV).rgb, texture2D(wallColor,wallUV).rgb, rubberSide);
diffuseColor.rgb = mix(diffuseColor.rgb, rubberCompound * rubberColor, tireMask);
`;
const relief = `
// Build the local tangents in view space. UV tangents on the donor would
// rotate the relief into the wrong direction on mirrored or atlased wheels.

vec3 rubberAlong = rubberArc - normal * dot(normal,rubberArc);
vec3 rubberTangent = rubberAlong * inversesqrt(max(dot(rubberAlong,rubberAlong),1e-5));
vec3 rubberAcross = cross(normal,rubberTangent);
vec2 treadN = texture2D(treadNormal,treadUV).xy * 2. - 1.;
vec2 wallN = texture2D(wallNormal,wallUV).xy * 2. - 1.;
vec3 treadBump = rubberAcross*treadN.x + rubberTangent*treadN.y;
vec3 wallBump = rubberTangent*wallN.x - rubberAcross*sign(rubberTx)*wallN.y;
normal = normalize(normal + tireMask * mix(treadBump,wallBump,rubberSide));
`;

function coat(source: MeshStandardMaterial, fit: Fit, maps: Maps, kind: NonNullable<ReturnType<typeof slot>>) {
  const material = source.clone();
  const key = source.customProgramCacheKey();
  const prior = source.onBeforeCompile;
  const {road,sidewall} = maps;
  const offset = kind === "dual" ? .51 : kind === "scania" ? .54 : kind === "dual-strip" ? .555 : 0;
  const surfaceOnly = kind.endsWith("strip") ? 1 : kind === "face" ? -1 : 0;
  // The work wheel alloy mask ends at .63 of the rolling radius.
  const bead = kind === "work" ? .67 : kind === "mixed" || kind === "timecar" || fit.bead < .32 ? .83 : Math.max(.32,fit.bead - .02);
  material.customProgramCacheKey = () => key + "|projected-rubber-3|" + kind;
  material.onBeforeCompile = function(shader, renderer) {
    prior.call(this,shader,renderer);
    Object.assign(shader.uniforms, {
      rubberOrigin:{value:fit.origin}, rubberAxle:{value:fit.axle},
      rubberLayout:{value:[offset,surfaceOnly]},
      rubberColor:{value:new Color(TIRE_COLOR)},
      rubberScale:{value:new Vector3(road.map.repeat.y,sidewall.map.repeat.x,bead)},
      treadColor:{value:road.map}, treadNormal:{value:road.normalMap}, treadRough:{value:road.roughnessMap},
      wallColor:{value:sidewall.map}, wallNormal:{value:sidewall.normalMap}, wallRough:{value:sidewall.roughnessMap},
    });
    shader.vertexShader = header + "uniform vec4 rubberOrigin, rubberAxle;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
      vec3 deltaRubber = position-rubberOrigin.xyz;
      vec3 axisRubber = rubberAxle.xyz;
      vec3 baseRubber = abs(axisRubber.y) > .9 ? vec3(1.,0.,0.) : vec3(0.,1.,0.);
      rubberPos = vec3(dot(deltaRubber,axisRubber)/rubberAxle.w, dot(deltaRubber,baseRubber)/rubberOrigin.w,
        dot(deltaRubber,cross(axisRubber,baseRubber))/rubberOrigin.w);
      vec3 arcRubber = cross(axisRubber,deltaRubber)/rubberOrigin.w;
      #ifdef USE_INSTANCING
        arcRubber = mat3(instanceMatrix)*arcRubber;
      #endif
      rubberArc = mat3(modelViewMatrix)*arcRubber;`);
    const finish = `
      roughnessFactor = mix(roughnessFactor, mix(texture2D(treadRough,treadUV).g,texture2D(wallRough,wallUV).g,rubberSide), tireMask);
      metalnessFactor *= 1. - tireMask;`;
    const fs = header + fragment + shader.fragmentShader;
    // The time machine reconstructs the entire alloy/tire atlas immediately
    // before lighting. Apply rubber after that pass so its tread stays visible.
    shader.fragmentShader = kind === "timecar"
      ? fs.replace("#include <lights_physical_fragment>", `{
          ${surface}
          ${finish}
          ${relief}
        }
        #include <lights_physical_fragment>`)
      : fs.replace("#include <color_fragment>", "#include <color_fragment>\n"+surface)
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n"+finish)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n"+relief);
  };
  coated.add(material);
  return material;
}

export function hasStockRubber(mesh: Mesh) {
  return mesh.material instanceof MeshStandardMaterial && coated.has(mesh.material);
}

// Suit individually authored wheels only. Keep ambiguous fused bodies, hub
// hardware, decals and legacy save IDs intact. A lease spans the whole car.
export function applyStockRubber(root: Object3D, id: string, ...others: Object3D[]) {
  const saved = new Map<Mesh, [MeshStandardMaterial, MeshStandardMaterial]>();
  const pool = new Map<MeshStandardMaterial, Map<Fit, MeshStandardMaterial>>();
  let maps: Maps | undefined;
  for (const group of [root,...others]) group.traverse(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof SkinnedMesh || hasStockRubber(mesh)) return;
    const m = mesh.material;
    if (!(m instanceof MeshStandardMaterial) || m.transparent || /decal|logo|badge|brake|caliper|letter|steering/i.test(m.name)) return;
    const kind = slot(id,mesh,m.name);
    if (!kind) return;
    const fit = profile(mesh.geometry, kind === "work");
    if (!fit) return;
    let variants = pool.get(m);
    if (!variants) pool.set(m, variants = new Map());
    let painted = variants.get(fit);
    if (!painted) {
      maps ??= acquireTireMaps(pattern(id));
      painted = coat(m,fit,maps,kind);
      variants.set(fit,painted);
    }
    saved.set(mesh,[m,painted]);
    mesh.material = painted;
  });
  return () => {
    for (const [mesh,[m,painted]] of saved) if (mesh.material === painted) mesh.material = m;
    for (const variants of pool.values()) for (const material of variants.values()) material.dispose();
    saved.clear();
    pool.clear();
    maps?.release();
  };
}
