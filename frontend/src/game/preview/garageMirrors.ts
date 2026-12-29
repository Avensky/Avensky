import { Color, DoubleSide, Mesh, MeshStandardMaterial, ShaderChunk, type BufferGeometry, type Material, type Object3D } from "three";

// The probe contains only luminous fixtures against black. Fill the dark
// angles with a box projection of the bay, using garageDoorLayout's wall
// limits and shutter spacing. It follows both the orbit and the door hinge.
const bayReflection = `
  vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  vec3 origin = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  vec2 wall = mix(vec2(-6.64, -6.18), vec2(8.50, 8.75), step(vec2(0.0), ray.xz));
  vec2 span = abs(wall - origin.xz) / max(abs(ray.xz), vec2(.001));
  vec3 hit = origin + min(span.x, span.y) * ray;
  float across = span.x < span.y ? hit.z : hit.x;
  float post = abs(mod(across - .575, 3.775) - 1.8875);
  float panel = smoothstep(.05, .24, post) * smoothstep(.18, .30, hit.y);
  float trim = 1.0 - smoothstep(.025, .10, abs(hit.y - 1.12));
  float band = smoothstep(1.4, 1.55, hit.y) * (1.0 - smoothstep(2.2, 2.4, hit.y));
  vec3 bay = vec3(.06, .075, .09) + vec3(.12, .15, .18) * panel * (1.0 + 2.0 * band + 1.8 * trim);
  vec3 concrete = vec3(.19, .18, .16) * (1.0 + clamp(ray.y, -.8, 0.0));
  radiance += mix(concrete, bay, smoothstep(-.08, .08, hit.y));
`;

function reflectBay(fragment: string, trim: boolean) {
  return fragment.replace("#include <lights_fragment_maps>", `
    ${ShaderChunk.lights_fragment_maps}
    #if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
      ${trim ? "if (vGarageMirror > 0.5)" : ""} { ${bayReflection} }
    #endif
  `);
}

// Only dedicated glass primitives. The Camaro interior shares int1.001, and
// one Supra bumper part actually uses mirror.001. Neither is a mirror face.
type Face = [mesh: string, slot: string, vertices: number, indices: number];
const faces = new Map<string, Face[]>([
  ["brz", [
    ["Mesh142_mirror_0", "mirror", 42, 42],
    ["Mesh154_mirror_0", "mirror", 42, 42],
    ["Mesh125_mirror_0", "mirror", 90, 90],
  ]],
  ["camaro", [
    ["MIRROR_LEFT_GLASS", "int1.001", 144, 726],
    ["MIRROR_RIGHT_GLASS", "int1.001", 50, 210],
    ["REARVIEW_MIRROR", "int1.001", 100, 459],
  ]],
  ["ae86", [["Mirrors", "Mirror.002", 734, 1512]]],
  ["mini", [["TRIM_GEO_9", "Mirror", 228, 228]]],
  ["cx30", [["bottom001_7", "mirror", 114, 498], ["console_air_intake001_10", "mirror", 105, 495]]],
  ["fortuner", [["BODYWORK_GEO_29", "fortuner_mirror", 152, 492], ["INTERIOR_GEO_30", "fortuner_mirror", 39, 138]]],
  ["landcruiser", [["TRIM_GEO_10", "landcruiser_mirror", 96, 306]]],
  ["enforcer", [["Mesh020_16", "mirror", 33, 81]]],
  ["interceptor", [["Mesh083_17", "mirror", 44, 114]]],
  ["supra-1998", [["int_2", "mirror.001", 166, 768]]],
]);

// One silver coating per owned preview. Three samples LiveGarage's existing
// fixture probe as the camera moves. No mirror camera or screen texture.
export function prepareGarageMirrors(root: Object3D, model: string, materials: Set<Material>, originals?: Map<Mesh, Material>) {
  let mirror: MeshStandardMaterial | undefined;
  for (const [name, slot, vertices, indices] of faces.get(model) ?? []) {
    const mesh = root.getObjectByName(name);
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) ||
        mesh.material.name !== slot || !mesh.material.visible ||
        mesh.geometry.attributes.position?.count !== vertices || mesh.geometry.index?.count !== indices) continue;
    if (!mirror) {
      // Preserve the slot name for the AE86 door split. The glass follows
      // its original door and the housing keeps its own paint material.
      mirror = new MeshStandardMaterial({
        name: slot, color: new Color(.72, .78, .84), metalness: .93, roughness: .06, side: DoubleSide,
      });
      mirror.onBeforeCompile = shader => { shader.fragmentShader = reflectBay(shader.fragmentShader, false); };
      materials.add(mirror);
    }
    originals?.set(mesh, mesh.material);
    mirror.userData.mirrorFace = true;
    mesh.material = mirror;
  }
  return mirror;
}

// In the light browse models the two sides and center mirror are baked into
// one trim draw. Keep that draw, the BRZ pane groups and the traffic buffers.
const trimLayouts = [
  { model: "brz", vertices: 139901, indices: 299349, ranges: [58951, 58968, 59863, 59884, 90078, 90100] },
  { model: "brz", vertices: 17988, indices: 74760, ranges: [8667, 8678, 8874, 8885, 12291, 12297] },
  { model: "camaro", vertices: 18019, indices: 46392, ranges: [7055, 7078, 7133, 7196, 5880, 5926] },
  { model: "camaro", vertices: 4387, indices: 17631, ranges: [1799, 1807, 1840, 1862, 1493, 1509] },
];

export function prepareGarageMirrorTrim(geometry: BufferGeometry, model: string, material: MeshStandardMaterial) {
  const { position, normal } = geometry.attributes;
  const layout = trimLayouts.find(item => item.model === model &&
    item.vertices === position?.count && item.indices === geometry.index?.count);
  if (!layout || !normal) return;
  // Reject a different decoder order before relying on gl_VertexID.
  const { ranges } = layout;
  for (let i = 0; i < ranges.length; i += 2) {
    for (let j = ranges[i]; j <= ranges[i + 1]; j++) {
      const x = position.getX(j), y = position.getY(j), z = position.getZ(j);
      if (normal.getZ(j) > -.85 || y < .81 || y > 1.26 || z < .13 || z > .36) return;
      if (i === 0 ? x > -.83 : i === 2 ? x < .79 : Math.abs(x) > .13) return;
    }
  }
  const finish = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    finish.call(this, shader, renderer);
    shader.uniforms.garageMirrors = { value: ranges };
    shader.vertexShader = "uniform ivec2 garageMirrors[3];\nvarying float vGarageMirror;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vGarageMirror = 0.0;
        for (int i = 0; i < 3; ++i) {
          if (gl_VertexID >= garageMirrors[i].x && gl_VertexID <= garageMirrors[i].y) vGarageMirror = 1.0;
        }
      `);
    shader.fragmentShader = "varying float vGarageMirror;\n" +
      reflectBay(shader.fragmentShader, true).replace("#include <lights_physical_fragment>", `
        if (vGarageMirror > 0.5) {
          diffuseColor.rgb = vec3(.72, .78, .84);
          metalnessFactor = .93;
          roughnessFactor = .06;
          totalEmissiveRadiance = vec3(0.0);
        }
        #include <lights_physical_fragment>
      `);
  };
}

/** Staging uses an alias for the same A80 GLB. The topology checks still apply. */
export function trialMirrors(root: Object3D, id: string) {
  const originals = new Map<Mesh, Material>();
  const owned = new Set<Material>();
  prepareGarageMirrors(root, id === "stage-supra-1998" ? "supra-1998" : id, owned, originals);
  return () => {
    for (const [mesh, source] of originals) mesh.material = source;
    for (const material of owned) material.dispose();
    originals.clear();
    owned.clear();
  };
}
