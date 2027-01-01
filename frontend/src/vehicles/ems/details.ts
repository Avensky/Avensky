import type { MeshStandardMaterial } from "three";
import { machineAlloy } from "../tools/fleetFinish.ts";
import { applyFleetSurface, sharedFleetRoughness } from "../tools/fleetMaterialLibrary.ts";

// Work on the fitted instance's material copies. Nothing is added to the
// chassis or the detachable hubs. Their GLB maps stay with the shared model.
function localFinish(m: MeshStandardMaterial, key: string, fragment: string) {
  m.customProgramCacheKey = () => "ems-detail-1-" + key;
  m.onBeforeCompile = shader => {
    const varying = "varying vec3 fitting;\n";
    shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n fitting = position;");
    shader.fragmentShader = varying + shader.fragmentShader.replace("#include <lights_physical_fragment>",
      fragment + "\n #include <lights_physical_fragment>");
  };
}

function roadRubber(m: MeshStandardMaterial, vito: boolean) {
  applyFleetSurface(m, "tire-rubber", true);
  if (vito) {
    m.bumpMap = m.map;
    m.roughnessMap = sharedFleetRoughness("rubber-micrograin");
  }
  // The Vito has low-contrast sRGB tread. Shvan has a linear height map.
  // Both are centred on local X and have a 350 mm rolling radius. Use the
  // existing blocks and lettering rather than superimpose a second tread.
  m.bumpScale = vito ? 4 : .28;
  localFinish(m, "tread", `
    float radius = length(fitting.yz);
    float road = smoothstep(.321,.345,radius);
    float rib = 1. - smoothstep(.001,.004,min(abs(radius-.246),abs(radius-.314)));
    rib *= 1. - smoothstep(.002,.009,fwidth(radius));
    float groove = 1. - smoothstep(.001,.013,diffuseColor.r);
    diffuseColor.rgb *= vec3(.96,1.,1.045) * (1.15 + .2*road + .26*rib);
    diffuseColor.rgb += vec3(.004) * (1. - groove);
    roughnessFactor = clamp(roughnessFactor + .13*road*groove - .08*rib, .65, .96);
  `);
}

function wheelFace(m: MeshStandardMaterial, vito: boolean) {
  applyFleetSurface(m, "rim-alloy");
  m.envMapIntensity = 1.12;
  if (vito) m.roughnessMap = sharedFleetRoughness("brushed-alloy");
  // Shvan's hub and lugs have their own chrome response on the packed
  // sheet. Leave that centre intact and machine the outer dish and lip.
  machineAlloy(m, {
    expression: vito ? "1." : "smoothstep(.085,.096,length(alloyPosition.yz))",
    scale: 2.25,
  });
}

function cabin(m: MeshStandardMaterial, vito: boolean) {
  if (!m.map) return;
  m.emissiveMap = m.map;
  m.emissive.setScalar(.10);
  if (vito) {
    m.metalness = .012;
    m.roughness = .78;
    m.bumpMap = m.map;
    m.bumpScale = .075;
  }
  // Both dashboards and all front seats share a sheet. Only the recessed
  // instrument print gets a backlight. Keep the cloth, floor and trim matte.
  // The Shvan seat island lies above u=.899 and below v=.149. The
  // floor and steering column overlap the cushions in local space.
  localFinish(m, vito ? "cab" : "interior", `
    vec3 q = fitting;
    bool panel = ${vito
      ? "q.x>.25 && q.x<.69 && q.y>1.12 && q.y<1.25 && abs(q.z-1.362)<.013"
      : "q.x>.05 && q.x<.65 && q.y>1.16 && q.y<1.31 && abs(q.z-1.6335)<.0002"};
    if (panel) totalEmissiveRadiance *= vec3(8.,9.,10.);
    bool seat = ${vito
      ? "q.z<.925 && abs(q.x)<.757 && q.y>.708 && (q.z<.51 || q.y<.89)"
      : "q.z>.74 && q.z<1.485 && abs(q.x)<.672 && q.y>.53 && vMapUv.x>.899 && vMapUv.y<.149"};
    if (seat) {
      diffuseColor.rgb *= ${vito ? "vec3(.38,.46,.54)" : "vec3(1.12,1.34,1.58)"};
      totalEmissiveRadiance = vec3(0.);
      roughnessFactor = .86;
      metalnessFactor = 0.;
    }
  `);
}

export function finishAmbulanceDetails(m: MeshStandardMaterial, role: string) {
  // The Shvan GLB packs height (R), roughness (G) and metallic (B) together.
  if (m.roughnessMap && m.roughnessMap === m.metalnessMap) {
    m.bumpMap = m.roughnessMap;
    m.bumpScale = .0016;
  }
  switch (role) {
    case "steel": case "rim":
      wheelFace(m, role === "steel");
      break;
    case "rubber": case "tire":
      roadRubber(m, role === "rubber");
      break;
    case "trim":
      m.metalness = .18;
      m.roughness = .42;
      m.roughnessMap = sharedFleetRoughness("rubber-micrograin");
      break;
    case "moulding":
      m.metalness = 0;
      m.roughness = .78;
      m.roughnessMap = sharedFleetRoughness("rubber-micrograin");
      m.bumpMap = m.map;
      m.bumpScale = .28;
      break;
    case "cab": case "interior":
      cabin(m, role === "cab");
      break;
    case "bottom":
      // The roof equipment also uses this sheet. Only the inner fenders
      // beside the axles need dark, non-reflective splash protection.
      localFinish(m, "liner", `
        float dz = min(abs(fitting.z-1.836),abs(fitting.z+1.299));
        if (abs(fitting.x)>.56 && fitting.y<.86 && dz<.46) {
          diffuseColor.rgb *= .69;
          roughnessFactor = max(roughnessFactor, .83);
          metalnessFactor = 0.;
        }
      `);
      break;
  }
}
