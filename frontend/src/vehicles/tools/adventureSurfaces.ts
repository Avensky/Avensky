import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color,
  CylinderGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping,
  TubeGeometry, Vector3, type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { fitTimecarDetail } from "./timecarDetails.ts";
import { dressTimecarHeadlampCorners, repairTimecarBodyPanels } from "./timecarBodyPanels.ts";
import { sharedFleetRoughness } from "./fleetMaterialLibrary.ts";

const equipped = "review-wrangler-unlimited-rubicon-2013";
const rackName = "car_suv_jeep_wrangler_rubiconchassis_mods_chassis_mods_None";
const hardParts = new Set(["car_suv_jeep_wrangler_rubicon:None1", "interior", "CP", "extra", "tire", "rims"]);

// Two raised wordmarks share CP with the hood and front grille. Only the
// isolated triangles have the lettering UVs, with intact painted faces below.
function plainTrim(mesh: Mesh, original: BufferGeometry) {
  const { index, attributes: { position: p, uv } } = original;
  if (!index || !uv || !p || original.groups.length) return;
  const hood = mesh.name === "Mesh029" && p.count === 1725 && index.count === 4173;
  const grille = mesh.name === "Mesh022_1" && p.count === 9917 && index.count === 24144;
  if (!hood && !grille) return;
  const marked = (i: number) => hood
    ? uv.getY(i) < .05 && uv.getX(i) < .442 && Math.abs(p.getX(i)) > .55
    : Math.abs(p.getX(i)) < .073 && p.getY(i) > 1.15 && p.getY(i) < 1.211 && p.getZ(i) > 1.87 &&
      uv.getX(i) < .08 && uv.getY(i) > .135 && uv.getY(i) < .36;
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    if (!(marked(a) && marked(b) && marked(c))) keep.push(a, b, c);
  }
  if (index.count - keep.length === 3 * (hood ? 332 : 306)) return original.clone().setIndex(keep);
}

// The front roof rack tube follows the passenger A-pillar. Route a separate
// intake just outside it, clear of the mirror at z=.46 and the hinged hood.
// Coordinates are in metres, in the same frame as the resting chassis.
function snorkel() {
  const parts: BufferGeometry[] = [];
  function add(part: BufferGeometry, tint: number) {
    const g = part.index ? part.toNonIndexed() : part;
    const rgb = new Color(tint);
    const color = new BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < color.count; i++) color.setXYZ(i, rgb.r, rgb.g, rgb.b);
    parts.push(g.setAttribute("color", color));
  }
  const housing = 0x25292d, clamp = 0x555d62;
  const path = new CatmullRomCurve3([
    new Vector3(-.712, 1.138, .975), new Vector3(-.818, 1.138, .963),
    new Vector3(-.881, 1.198, .887), new Vector3(-.890, 1.330, .785),
    new Vector3(-.884, 1.455, .704), new Vector3(-.855, 1.740, .536),
    new Vector3(-.833, 1.923, .438), new Vector3(-.833, 2.014, .430),
  ]);
  add(new TubeGeometry(path, 28, .043, 12), housing);
  add(new CylinderGeometry(.057, .061, .043, 16).rotateZ(Math.PI / 2).translate(-.744, 1.138, .970), 0x171b1e);
  // Each saddle bridges from the existing rack to a band on the new riser.
  for (const [x, y, z] of [[-.884, 1.455, .704], [-.855, 1.740, .536]]) {
    add(new BoxGeometry(.082, .024, .027).translate(x + .041, y, z - .044), housing);
    add(new CylinderGeometry(.048, .048, .030, 12).rotateX(-.53).translate(x, y, z), clamp);
  }
  add(new CylinderGeometry(.051, .047, .042, 12).translate(-.833, 1.967, .430), 0x16191a);
  add(new RoundedBoxGeometry(.149, .116, .172, 1, .030).translate(-.833, 2.036, .469), housing);
  add(new BoxGeometry(.110, .072, .009).translate(-.833, 2.036, .555), 0x080a0c);
  for (let i = -2; i <= 2; i++)
    add(new BoxGeometry(.108, .005, .014).rotateX(.35).translate(-.833, 2.036 + i * .014, .559), 0x444b50);

  const intake = new Mesh(mergeGeometries(parts), new MeshStandardMaterial({
    name: "Moulded intake", vertexColors: true, metalness: .06, roughness: .64,
  }));
  intake.name = "equipped-snorkel";
  intake.castShadow = intake.receiveShadow = true;
  return intake;
}

// Glossy shading was interpolating the folded underside into the outer
// panels. Weight normals by triangle area while retaining vertex IDs, seams,
// and triangle order for the gullwing hinge, part masks and collision fits.
function panelGeometry(source: BufferGeometry, steel: boolean) {
  const copy = source.clone();
  if (steel) {
    if (!repairTimecarBodyPanels(copy)) copy.computeVertexNormals();
    // This particular bare-metal draw has no UVs. Run the brushed grain
    // lengthwise on the hood, roof and doors with continuous local mapping.
    const p = copy.attributes.position;
    const uv = new BufferAttribute(new Float32Array(p.count * 2), 2);
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) * .34, (p.getY(i) + p.getX(i)) * 8);
    copy.setAttribute("uv", uv);
  } else {
    copy.computeVertexNormals();
    dressTimecarHeadlampCorners(copy);
  }
  return copy;
}

// The rim tile has no mipmaps. On long shallow panels it produces visible
// interference bands. Reuse its bytes with a separate filtered sampler.
let sheet: DataTexture | undefined;
function brushedSheet() {
  if (sheet) return sheet;
  const { data, width, height } = sharedFleetRoughness("brushed-alloy").image;
  sheet = new DataTexture(data, width, height);
  sheet.name = "Brushed sheet";
  sheet.wrapS = sheet.wrapT = RepeatWrapping;
  sheet.minFilter = LinearMipmapLinearFilter;
  sheet.magFilter = LinearFilter;
  sheet.generateMipmaps = true;
  sheet.needsUpdate = true;
  return sheet;
}

// One draw contains the entire wheel. Its untransformed UVs separate the
// original tread at the top of the atlas from the hardware and alloy swatches
// at bottom right. Keep the normal relief without the printed sidewall.
function timeWheel(material: MeshStandardMaterial, front: boolean) {
  material.map = null;
  material.userData.timeWheelFinish = true;
  // The export's zero factor otherwise cancels the rubber micrograin.
  material.roughness = 1;
  material.roughnessMap = sharedFleetRoughness("rubber-micrograin");
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|time-wheel-" + (front ? "front" : "rear");
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    shader.vertexShader = "varying vec3 timeWheelPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n timeWheelPoint = position;");
    shader.fragmentShader = "varying vec3 timeWheelPoint;\n" + shader.fragmentShader.replace(
      "#include <normal_fragment_maps>", `
        vec3 timeWheelBase = normal;
        #include <normal_fragment_maps>
      `).replace("#include <lights_physical_fragment>", `
      {
        // Isolate these locals from the garage's environment lighting.
        // Fold both outward faces into the same half-degree camber frame.
        vec2 wheelSide = vec2(abs(timeWheelPoint.x),timeWheelPoint.y);
        float depth = dot(wheelSide,vec2(.999962,.008727));
        float wheelR = length(vec2(dot(wheelSide,vec2(-.008727,.999962)),timeWheelPoint.z));
        vec2 wheelUV = vRoughnessMapUv;
        float tread = step(.56,wheelUV.x)*(1.-step(.127,wheelUV.y))*step(.24,wheelR);
        float grooves = smoothstep(.11,.46,length(normal-timeWheelBase))*tread;
        normal = mix(timeWheelBase,normal,tread);
        float bead = ${front ? ".196" : ".208"};
        float alloy = step(.90,wheelUV.x)*step(.76,wheelUV.y);
        float tire = (1.-alloy)*step(.169,wheelR);
        float hardware = alloy*(1.-step(.88,wheelUV.y));
        // Each axle has its own conical spoke face. The slots and the disc
        // behind them lie below it even at the same radius.
        float face = smoothstep(-.005,.0005,depth-(${front ? ".0535+.239" : ".0455+.365"}*wheelR));
        float lip = smoothstep(bead-.030,bead-.021,wheelR);
        float hub = smoothstep(${front ? ".058,.071" : ".062,.075"},depth);
        float bright = mix(hub,max(face,lip),smoothstep(.080,.094,wheelR));
        float cap = 1.-smoothstep(.022,.025,wheelR);
        bright *= (1.-.77*cap)*(1.-.68*hardware)*smoothstep(.035,.054,depth);
        float grain = cos(wheelR*1370.)*(1.-smoothstep(.001,.003,fwidth(wheelR)));
        vec3 metal = mix(vec3(.034,.041,.049),vec3(.54,.58,.62),bright)*(1.+.04*grain);
        float rimLight = 1.-abs(dot(normal,normalize(vViewPosition)));
        totalEmissiveRadiance += metal*(.085+.25*rimLight*rimLight)*bright*(1.-tire);
        float rib = abs(abs(wheelR-bead-${front ? ".036" : ".047"})-${front ? ".025" : ".036"});
        float beadRing = 1.-smoothstep(.001,.0035,rib);
        vec3 rubber = vec3(.019,.021,.023)*(1.+.53*beadRing+.075*grain+.19*tread-.81*grooves);
        diffuseColor.rgb = mix(metal,rubber,tire);
        roughnessFactor = mix(.44-.205*bright+.022*grain,
          .84*roughnessFactor+.09*tread+.05*grooves-.09*beadRing,tire);
        metalnessFactor = (.49+.31*bright)*(1.-tire);
      }
      #include <lights_physical_fragment>
      `);
  };
}

const wheels = new Map([
  ["SPIN_FL_GEO", [4064, 13899]], ["SPIN_FR_GEO", [4058, 13869]],
  ["SPIN_RL_GEO", [4073, 13971]], ["SPIN_RR_GEO", [4032, 13926]],
]);

export function fitAdventureSurfaces(model: string, root: Object3D, carriers: readonly (Object3D | null)[] = []) {
  const jeep = model === equipped;
  if (!jeep && model !== "timecar") return;
  const restore: (() => void)[] = [];
  const owned = new Map<MeshStandardMaterial, Map<string, MeshStandardMaterial>>();
  const visit = (mesh: Object3D) => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
    const source = mesh.material, slot = source.name;
    const original: BufferGeometry = mesh.geometry, p = original.attributes.position?.count, n = original.index?.count;
    let role: string;
    if (jeep) {
      // The exporter set BLEND even on opaque RGB maps. In particular CP
      // (both bumpers), the body hardware and the roof rack were drawing
      // without depth writes. Preserve glass, lamps and separate markings.
      if (!hardParts.has(slot) || !source.map || /^car_suv_jeep_wrangler_rubiconlights_/.test(mesh.name) ||
          source.alphaTest || source.alphaMap || source.userData.cabinWindow) return;
      const trim = slot === "CP" ? plainTrim(mesh, original) : undefined;
      if (trim) {
        mesh.geometry = trim;
        restore.push(() => { if (mesh.geometry === trim) mesh.geometry = original; trim.dispose(); });
      }
      role = "solid";
    } else {
      const detail = fitTimecarDetail(mesh, source);
      if (detail) {
        restore.push(detail);
        return;
      }
      const steel = mesh.name === "Mesh046_18" && slot === "Time:BTTF_TimeMachine1_1985Paint_Material1" &&
        p === 2019 && n === 8775;
      const bumper = mesh.name === "Mesh046_17" && slot === "paint_2" && p === 486 && n === 2244;
      if ((steel || bumper) && !original.hasAttribute("uv") && !source.map) {
        const copy = panelGeometry(original, steel);
        mesh.geometry = copy;
        restore.push(() => { if (mesh.geometry === copy) mesh.geometry = original; copy.dispose(); });
        role = steel ? "steel" : "bumper";
      } else {
        const wheel = wheels.get(mesh.name);
        if (!wheel || source.userData.timeWheelFinish || wheel[0] !== p || wheel[1] !== n ||
            slot !== "Time:BTTF_TimeMachine1_1985_Wheel1A_3D_3DWheel1A_Material1" || !original.hasAttribute("uv")) return;
        role = mesh.name.startsWith("SPIN_F") ? "front" : "rear";
      }
    }
    let variants = owned.get(source);
    if (!variants) owned.set(source, variants = new Map());
    let copy = variants.get(role);
    if (!copy) {
      copy = source.clone();
      copy.onBeforeCompile = source.onBeforeCompile;
      copy.customProgramCacheKey = source.customProgramCacheKey;
      if (copy instanceof MeshPhysicalMaterial) {
        copy.specularColor.set(0xffffff);
        copy.transmission = 0;
      }
      if (jeep) {
        copy.transparent = false;
        copy.opacity = 1;
        copy.depthWrite = true;
        if (slot === "tire") {
          copy.metalness = 0;
          copy.roughness = .89;
        }
      } else if (role === "steel") {
        copy.color.set(0xaeb3b7);
        copy.metalness = .69;
        copy.roughness = .45;
        copy.roughnessMap = brushedSheet();
      } else if (role === "bumper") {
        copy.color.set(0x62686e);
        copy.roughness = .49;
        copy.metalness = .16;
      } else timeWheel(copy, role === "front");
      variants.set(role, copy);
    }
    mesh.material = copy;
    restore.push(() => { if (mesh.material === copy) mesh.material = source; });
  };
  root.traverse(visit);
  for (const carrier of carriers) carrier?.traverse(visit);
  if (jeep) {
    const rack = root.getObjectByName(rackName);
    if (rack instanceof Mesh && rack.material.name === "extra" && rack.geometry.attributes.position?.count === 4919 &&
        rack.geometry.index?.count === 11292 && !root.getObjectByName("equipped-snorkel")) {
      const intake = snorkel();
      root.add(intake);
      restore.push(() => { intake.removeFromParent(); intake.geometry.dispose(); intake.material.dispose(); });
    }
  }
  if (!restore.length) return;
  return () => {
    for (const undo of restore.splice(0)) undo();
    owned.forEach(variants => variants.forEach(material => material.dispose()));
    owned.clear();
  };
}

// The reduced trims bake opaque net sheets into the equipment draw.
// Their contiguous run starts at the console and borders the radiator.
// The loading seed retains just the console after the radiator.
function removeTimecarFleetNets(geometry: BufferGeometry) {
  const { index, attributes: { position: p, color } } = geometry;
  if (!index || !p || !color || color.count !== p.count || geometry.groups.length) return;
  const seed = p.count === 236;
  const fit = seed ? [822, 4, 10] : p.count === 78755 ? [195333, 134, 295] :
    p.count === 10982 ? [47538, 44, 93] : p.count === 4718 ? [17592, 24, 41] : undefined;
  if (!fit || index.count !== fit[0]) return;
  const ids = index.array;
  const [x, y, z] = seed ? [.078, .688, -.273] : [.0805, .5585, -.5325];
  const first = ids.findIndex((v, i) => i % 3 === 0 && Math.abs(p.getX(v) - x) < .001 &&
    Math.abs(p.getY(v) - y) < .001 && Math.abs(p.getZ(v) - z) < .001);
  const end = first + 3 * fit[1];
  if (first <= 0 || end >= ids.length || Math.abs(p.getZ(ids[seed ? first - 1 : end]) - 1.914) > .001) return;
  let net = 0;
  for (let i = first; i < end; i++) {
    const v = ids[i], gray = color.getX(v);
    if (gray !== color.getY(v) || gray !== color.getZ(v)) return;
    if (Math.round(gray * 255) === (seed ? 1 : 29)) net++;
  }
  if (net !== fit[2]) return;
  const kept = ids.slice(0, ids.length - (end - first));
  kept.set(ids.subarray(end), first);
  geometry.setIndex(new BufferAttribute(kept, 1));
}

// Before caching distant trim, bring the two baked neutral swatches in line
// with the full shell. Bright headlamp and exhaust inserts share this mesh.
export function prepareAdventureFleetTrim(model: string, geometry: BufferGeometry) {
  if (model !== "timecar") return;
  removeTimecarFleetNets(geometry);
  const { position: p, color } = geometry.attributes;
  if (!p || !color || color.count !== p.count) return;
  for (let i = 0; i < p.count; i++) {
    const gray = color.getX(i);
    if (gray !== color.getY(i) || gray !== color.getZ(i)) continue;
    if (Math.round(gray * 255) === 63) {
      color.setXYZ(i, .423, .45, .474);
    } else if (Math.round(gray * 255) === 229 && Math.abs(Math.abs(p.getX(i)) - .758) < .13) {
      const front = p.getZ(i) > 0;
      const r = Math.hypot(p.getY(i) - (front ? .294 : .330), p.getZ(i) - (front ? 1.273 : -1.161));
      if (r < (front ? .203 : .217)) color.setXYZ(i, .27, .30, .33);
    }
  }
  color.needsUpdate = true;
}
