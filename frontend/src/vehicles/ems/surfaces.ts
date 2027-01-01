import { DoubleSide, Mesh, MeshStandardMaterial, type BufferGeometry, type Material, type Object3D } from "three";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../../game/preview/windowTones.ts";
import { mirrorGlass } from "../tools/fleetReflections.ts";

export const vitoAmbulance = "review-vito-ambulance";
export const shvanAmbulance = "review-shvan-92";

// The two painted atlases contain the EMS stripes, crosses, lettering and
// separate dark hardware. Refinish just the neutral white enamel under them.
export function protectAmbulanceInk(coat: MeshStandardMaterial) {
  if (!coat.map) return;
  coat.customProgramCacheKey = () => "ems-shell-1";
  coat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      #ifdef USE_MAP
        vec3 ink = sampledDiffuseColor.rgb;
        float lo = min(min(ink.r, ink.g), ink.b);
        float hi = max(max(ink.r, ink.g), ink.b);
        float enamel = smoothstep(.26,.52,lo)*(1.-smoothstep(.07,.19,hi-lo));
        diffuseColor.rgb = mix(ink,diffuseColor.rgb,enamel);
      #endif
    `);
  };
}

function pane(m: MeshStandardMaterial, printed: boolean) {
  const tone = WINDOW_TONES[DEFAULT_WINDOW_TONE];
  m.transparent = true;
  m.opacity = tone.opacity;
  m.depthWrite = false;
  m.forceSinglePass = true;
  m.metalness = 0;
  m.side = DoubleSide;
  m.roughness = tone.roughness;
  m.userData.cabinWindow = true;
  m.color.set(tone.color);
  if (!printed) m.map = null;
  else {
    // Vito rear glazing carries the service phone number. The clear region
    // of this print is black with constant alpha, not a window multiplier.
    m.customProgramCacheKey = () => "ems-rear-print-1";
    m.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #ifdef USE_MAP
          vec4 lettering = texture2D(map,vMapUv);
          float cover = smoothstep(.007,.12,max(max(lettering.r,lettering.g),lettering.b));
          diffuseColor = mix(diffuseColor,vec4(lettering.rgb,.92),cover);
        #endif
      `);
    };
  }
}

// This chrome mesh also carries the measured headlamp reflectors. Retain
// its exact element order and material slot for the indexed optical masks.
function mirrorFaces(m: MeshStandardMaterial) {
  m.customProgramCacheKey = () => "ems-vito-mirrors-1";
  m.onBeforeCompile = shader => {
    shader.vertexShader = "varying float mirrorPane;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      mirrorPane = abs(position.x)>.90 && position.y>1.10 && position.z>1.08 && position.z<1.20 ? 1. : 0.;
    `);
    shader.fragmentShader = "varying float mirrorPane;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      if (mirrorPane > .5) {
        diffuseColor.rgb = vec3(.68,.75,.83);
        metalnessFactor = .95;
        roughnessFactor = .055;
      }
    `);
  };
}

// Each Vito cab pane shares the front-cover material. Shvan mirror glass
// shares a sheet with the chassis and mirror housings. Split only those
// exact fitted meshes. Keep the original attributes and index buffers intact.
function partition(g: BufferGeometry, glass: boolean) {
  const p = g.attributes.position, index = g.index;
  if (p?.count !== (glass ? 869 : 4607) || index?.count !== (glass ? 4518 : 14913) || g.groups.length) return;
  const base: number[] = [], picked: number[] = [];
  for (let i=0; i<index.count; i+=3) {
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
    const face = i/3, paired = face >= 2453 ? face-661 : face;
    const pick = glass ? p.getY(a)>1 : paired>=1792 && paired<=1795 || paired>=1870 && paired<=1873;
    if (glass) {
      if ((p.getY(b)>1)!==pick || (p.getY(c)>1)!==pick) return;
    } else if (pick) {
      for (const j of [a,b,c]) {
        const x=Math.abs(p.getX(j)), y=p.getY(j), z=p.getZ(j);
        if (!(x>.98 && x<1.18 && y>1.33 && y<1.50 && z>1.37 && z<1.44)) return;
      }
    }
    (pick ? picked : base).push(a,b,c);
  }
  if (picked.length !== (glass ? 817 : 16)*3) return;
  const copy = g.clone();
  copy.setIndex(base.concat(picked));
  copy.addGroup(0,base.length,0);
  copy.addGroup(base.length,picked.length,1);
  return copy;
}

// The donor maps the cowl onto two spare steering rims, and the sixteen
// instrument faces onto a dark floor tile. The lower edge of the cabin
// sheet contains the original radio and dials. Map the recessed display
// directly onto this print. Its 15 vertices are independent of the surround.
function cabinUVs(g: BufferGeometry) {
  const p=g.attributes.position, uv=g.attributes.uv, index=g.index;
  if (p?.count!==3712 || uv?.count!==p.count || index?.count!==13230) return;
  const panel=new Set<number>();
  function onFace(i: number) {
    return Math.abs(p.getZ(i)-1.6335)<.0002 && p.getX(i)>.05 && p.getX(i)<.65 &&
        p.getY(i)>1.16 && p.getY(i)<1.31;
  }
  for (let i=0;i<index.count;i+=3) {
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
    if (onFace(a) && onFace(b) && onFace(c)) panel.add(a).add(b).add(c);
  }
  if (panel.size!==15) return;
  let faces=0;
  for (let i=0;i<index.count;i+=3) {
    const count=Number(panel.has(index.getX(i)))+Number(panel.has(index.getX(i+1)))+Number(panel.has(index.getX(i+2)));
    if (count===3) faces++;
    else if (count!==0) return;
  }
  if (faces!==16) return;
  const copy=g.clone(), target=copy.attributes.uv;
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    if (panel.has(i)) {
      // +X points to the driver's side. Keep the dial labels upright.
      const u=x>.2 ? .198+(.6395-x)*.489 : .164-(x-.052)*.725;
      target.setXY(i,u,.997-(y-1.1664)*.56);
    } else if (y>1.23 && y<1.41 && z>1.8 && uv.getX(i)>.84 && uv.getY(i)>.27 && uv.getY(i)<.37) {
      target.setXY(i,.857-.121*x,.409+(z-1.9)*.26);
    }
  }
  return copy;
}

function finish(m: MeshStandardMaterial, role: string) {
  switch (role) {
    case "window": case "print":
      pane(m,role==="print" && !!m.map);
      break;
    case "cover":
      m.map=null;
      m.transparent=true;
      m.depthWrite=false;
      m.forceSinglePass=true;
      m.color.set(0xe9f4ff);
      m.opacity=.135;
      m.metalness=0;
      m.roughness=.11;
      break;
    case "mirror":
      mirrorFaces(m);
      break;
    case "steel":
      m.metalness=.81;
      m.roughness=.285;
      m.envMapIntensity=1.12;
      break;
    case "trim":
      m.metalness=.15;
      m.roughness=.49;
      break;
    case "rubber":
      m.metalness=0;
      m.roughness=.83;
      m.bumpMap=m.map;
      m.bumpScale=.0022;
      break;
    case "cab":
      m.metalness=.012;
      m.roughness=.74;
      m.emissiveMap=m.map;
      m.emissive.setScalar(.19);
      break;
    default:
      // Packed, linear data. Standard glTF already reads roughness (G)
      // and metallic (B). R carries the donor height samples.
      if (m.roughnessMap && m.roughnessMap===m.metalnessMap) {
        m.bumpMap=m.roughnessMap;
        m.bumpScale=role==="tire" ? .0035 : .0016;
      }
      if (role==="interior") {
        m.emissiveMap=m.map;
        m.emissive.setScalar(.23);
      }
  }
}

const shvanWindows = new Set(["Windshield","Body_glass","Glass_Driver","Glass_Passanger"]);
function roleFor(node: Mesh, m: MeshStandardMaterial, vito: boolean) {
  const name=node.name;
  if (vito) {
    if (name==="Body_glass_22" && m.name==="glass.22") return "print";
    if (name==="Body_Chrome" && m.name==="Chrome" && node.geometry.index?.count===47910) return "mirror";
    if (/^Wheel_[FB][LR]_/.test(name) && name.endsWith("_"+m.name)) {
      if (m.name==="Chrome_Matte") return "steel";
      if (m.name==="Plastic") return "trim";
      if (m.name==="tire") return "rubber";
    }
    if (name==="Body_v_interior" && m.name==="v_interior") return "cab";
  } else {
    if (m.name==="window" && shvanWindows.has(name)) return "window";
    if (m.name==="lens" && name==="Headlights_Glass") return "cover";
    if (/^(bottom|interior|rim|tire)$/.test(m.name)) return m.name;
  }
}

// Called after hubs have been detached in the driving path. Source geometry,
// atlas textures and parsed materials remain owned by the shared vehicle.
export function prepareAmbulanceSurfaces(id: string, ...roots: Object3D[]) {
  const originals = new Map<Mesh,[BufferGeometry,Material]>();
  const copies = new Map<MeshStandardMaterial,Map<string,MeshStandardMaterial>>();
  const temporary = new Set<MeshStandardMaterial>();
  const vito = id===vitoAmbulance;
  function copy(m:MeshStandardMaterial, role:string) {
    let roles=copies.get(m);
    if (!roles) copies.set(m,roles=new Map());
    const old=roles.get(role);
    if (old) return old;
    const made=m.clone();
    finish(made,role);
    roles.set(role,made);
    temporary.add(made);
    return made;
  }
  if (vito || id===shvanAmbulance) for (const root of roots) root.traverse(node=>{
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial) || originals.has(node)) return;
    const source=node.material;
    if (vito ? node.name==="Body_glass" && source.name==="glass" : node.name==="Bottom" && source.name==="bottom") {
      const parts=partition(node.geometry,vito);
      if (!parts) return;
      originals.set(node,[node.geometry,source]);
      node.geometry=parts;
      const part=vito ? copy(source,"window") : mirrorGlass("Shvan mirror glass",source.flatShading);
      temporary.add(part);
      node.material=[copy(source,vito?"cover":"bottom"),part];
      return;
    }
    const role=roleFor(node,source,vito);
    if (!role) return;
    originals.set(node,[node.geometry,source]);
    if (role==="interior" && node.name==="Interior") node.geometry=cabinUVs(node.geometry) ?? node.geometry;
    node.material=copy(source,role);
  });
  return ()=>{
    for (const [node,[geometry,material]] of originals) {
      if (node.geometry!==geometry) node.geometry.dispose();
      node.geometry=geometry;
      node.material=material;
    }
    for (const m of temporary) m.dispose();
    originals.clear(); copies.clear(); temporary.clear();
  };
}
