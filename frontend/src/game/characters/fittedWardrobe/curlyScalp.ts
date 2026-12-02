import { BufferAttribute, BufferGeometry, Color, type MeshStandardMaterial, type Texture } from "three";
import type { HairPalette } from "./hairColors";

// Current fitted exports append scalp cards after the original, disconnected curl islands.
// Counts and the index split identify those revisions.
// Each line gives millimetres above 1.5 m in Vesper bind space, every 10° from her forehead.
const profiles = {
  Curly_01: { vertices: 67500, triangles: 79502, locks: 37107, lockTriangles: 48466,
    line: [122,122,121,117,109,85,73,65,64,79,77,61,46,39,34,31,29,28,28,28,29,31,34,39,46,61,77,79,65,67,72,83,109,116,120,122] },
  Curly_02: { vertices: 180699, triangles: 179736, locks: 23502, lockTriangles: 30776,
    line: [118,119,116,111,99,86,71,61,66,79,77,58,40,29,23,20,19,20,22,20,19,20,23,29,40,58,77,79,66,61,71,86,99,111,116,119] },
  Curly_03: { vertices: 196498, triangles: 184960, locks: 16065, lockTriangles: 21080,
    line: [122,126,128,124,111,94,79,64,62,80,77,56,37,26,21,18,16,16,17,16,16,18,21,26,37,56,77,80,68,67,78,91,102,112,118,120] },
};
type Cut = keyof typeof profiles;

export function isCurlyCut(name: string): name is Cut {
  return Object.hasOwn(profiles, name);
}

const retained = new WeakMap<BufferGeometry, BufferGeometry>();

export function curlyLocksGeometry(cut: Cut, source: BufferGeometry) {
  const spec = profiles[cut];
  const index = source.index;
  if (source.getAttribute("position")?.count !== spec.vertices || index?.count !== 3 * spec.triangles) return;
  const cached = retained.get(source);
  if (cached) return cached;
  if (Object.values(source.attributes).some(a => !(a instanceof BufferAttribute) || a.count !== spec.vertices)) return;
  const split = 3 * spec.lockTriangles;
  // The two groups must also be disconnected. A reordered future export with
  // the same counts must keep its original scalp.
  const indices = index.array;
  for (let i = 0; i < indices.length; i++) {
    if ((i < split) !== (indices[i] < spec.locks)) return;
  }
  const locks = new BufferGeometry();
  for (const [name, src] of Object.entries(source.attributes)) {
    const attr = src as BufferAttribute;
    locks.setAttribute(name, new BufferAttribute(attr.array.subarray(0, spec.locks * attr.itemSize), attr.itemSize, attr.normalized));
  }
  locks.setIndex(new BufferAttribute(indices.subarray(0, split), 1));
  retained.set(source, locks);
  function release() {
    source.removeEventListener("dispose", release);
    retained.delete(source);
    locks.dispose();
  }
  source.addEventListener("dispose", release);
  return locks;
}

export const curlyBorder = `
  uniform float curlyEdge[36];
  float curlyHairline(float azimuth) {
    float t = fract(azimuth / 6.2831853 + 1.) * 36.;
    int i = int(floor(t)) % 36;
    float a = curlyEdge[(i+35)%36], b = curlyEdge[i], c = curlyEdge[(i+1)%36], d = curlyEdge[(i+2)%36];
    float f = fract(t);
    return clamp(b + .5*f*(c-a + f*(2.*a-5.*b+4.*c-d + f*(3.*(b-c)+d-a))), min(b,c), max(b,c));
  }
`;

export function curlyEdgeUniform(cut: Cut) {
  return { value: profiles[cut].line.map(mm => 1.5 + 0.001 * mm) };
}

// Use the same periodic, bounded Catmull-Rom curve as curlyHairline in the face shader.
export function curlyHairlineHeight(line: number[], angle: number) {
  const t = ((angle / (2 * Math.PI)) % 1 + 1) % 1 * line.length;
  const i = Math.floor(t), f = t - i;
  const a = line[(i + line.length - 1) % line.length], b = line[i];
  const c = line[(i + 1) % line.length], d = line[(i + 2) % line.length];
  const height = b + .5 * f * (c - a + f * (2*a - 5*b + 4*c - d + f * (3*(b-c) + d-a)));
  return Math.max(Math.min(b,c), Math.min(Math.max(b,c), height));
}

// Pigment lives on the animated Face4 skin, so the roots follow the head at each expression and turn.
export function prepareCurlyScalp(cut: Cut, material: MeshStandardMaterial, atlas: Texture, contact?: number[]) {
  const visible = { value: 0 };
  const base = { value: new Color() }, roots = { value: new Color() };
  const heights = contact ? { value: contact } : curlyEdgeUniform(cut);
  const previous = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|curly-scalp-" + cut + (contact ? "-contact" : "");
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, { curlyBase: base, curlyRoots: roots, curlyEdge: heights, curlyVisible: visible, curlyFiberMap: { value: atlas } });
    shader.vertexShader = "varying vec3 vCurlyScalp;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nvCurlyScalp = position;");
    shader.fragmentShader = `
      varying vec3 vCurlyScalp;
      uniform float curlyVisible;
      uniform sampler2D curlyFiberMap;
      uniform vec3 curlyBase, curlyRoots;
      ${curlyBorder}
      float curlyFiber(float phase) {
        return sin(phase) * (1. - smoothstep(.65, 2.8, fwidth(phase)));
      }
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec3 scalp = vCurlyScalp - vec3(0.,1.565,.009);
      float angle = atan(scalp.x, scalp.z + .000001);
      float inside = vCurlyScalp.y - curlyHairline(angle);
      // Flow follows the centre part, lifted pony, or swept forelock respectively.
      vec3 radial = normalize(scalp + vec3(0.,.00001,0.));
      float flow = ${cut === "Curly_02" ? "atan(radial.x, radial.y - .58 * radial.z + .04)" :
        cut === "Curly_03" ? "angle + .59 * radial.y + .28 * radial.z" : "angle + .23 * sin(2.*angle) * radial.y"};
      float phase = 228. * flow + 4. * sin(9. * flow + 14. * radial.y) + 1.4 * sin(27. * flow - 16. * radial.z);
      float fibers = .55 * curlyFiber(phase) + .29 * curlyFiber(phase * 1.81 + 2.) + .16 * curlyFiber(phase * 3.17);
      float bank = .5 + .5 * sin(31. * flow + 7. * radial.y);
      // Follow the pull of each style with a dense strip of the original strand atlas.
      float across = flow * 5. + .24*sin(9.*flow + 8.*radial.y) + .12*sin(21.*flow);
      float mirrorU = 1. - abs(2.*fract(across)-1.);
      float along = .21 + .12*sin(1.9*radial.y + 1.7*radial.z + cos(angle));
      vec4 strand = texture2D(curlyFiberMap, vec2(.102 + .062*mirrorU, along));
      float relief = clamp(log2(max(.0007,dot(strand.rgb,vec3(.213,.715,.072))) / .0056),-2.,2.);
      // Both ends of the feather are inside the traced edge, including the sideburn and ear notches.
      float column = phase / 6.2831853;
      float seed = fract(sin(floor(column)*78.233)*43758.5453);
      float width = fwidth(column);
      float aa = clamp(width,.025,.5);
      float distanceToFiber = abs(fract(column)-(.28+.43*seed));
      float stroke = 1.-smoothstep(max(0.,.15-.5*aa),.15+.65*aa,distanceToFiber);
      stroke = mix(stroke,.30,smoothstep(.32,.9,width));
      float strandStart = .0004 + .0018*seed;
      float tips = stroke * smoothstep(strandStart,strandStart+.0018,inside);
      float bodyStart = .003 + .0016*bank + .0014*(1.-strand.a);
      float body = smoothstep(bodyStart,bodyStart+.007,inside);
      ${cut === "Curly_01" && contact ? `
      float front = smoothstep(.30,.64,cos(angle));
      // The narrow feather meets the seated lock roots, even between their atlas cutouts.
      body = mix(body, smoothstep(-.0022,.0024,inside),front);
      tips = max(tips, front*stroke*smoothstep(-.0045,-.001,inside));
      ` : ""}
      float coverage = curlyVisible * mix(tips,1.,body);
      vec3 pigment = mix(curlyRoots, curlyBase, .57 + .14 * bank);
      diffuseColor.rgb = mix(diffuseColor.rgb, pigment * (1.03 + .19*relief + .18*fibers + .09*bank), coverage);
    `).replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, .55 + .08*bank, coverage);
    `);
  };
  material.needsUpdate = true;
  return {
    setVisible: (show: boolean) => { visible.value = Number(show); },
    setPalette: (palette: HairPalette, original = false) => {
      base.value.set(original ? "#382b23" : palette.base);
      roots.value.set(original ? "#231a17" : palette.roots);
    },
  };
}
