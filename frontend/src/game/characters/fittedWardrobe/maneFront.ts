import { BufferGeometry, Float32BufferAttribute, MathUtils, type MeshStandardMaterial, Uint16BufferAttribute } from "three";

// Vesper's front scalp in bind space, sampled every 15 degrees from the centre.
// Hairline height above 1.5 m and radii 10 mm below, at, and 20 mm above it, all in mm.
const forehead = [
  [119, 89.3, 84.9, 67.8],
  [118, 87.3, 83.1, 66.8],
  [111, 83.4, 80.0, 68.5],
  [94.5, 77.7, 76.4, 71.4],
  [76, 70.6, 70.5, 70.1],
];

function scalpPoint(angle: number, height: number, clearance: number) {
  const step = Math.min(4, Math.abs(angle) / (Math.PI / 12));
  const index = Math.min(3, Math.floor(step));
  const [line, below, at, above] = forehead[index].map((value, i) => MathUtils.lerp(value, forehead[index + 1][i], step - index));
  // Interpolate the actual curvature through all three measured depths.
  const radius = (below * height * (height - 20) / 300 - at * (height + 10) * (height - 20) / 200
    + above * height * (height + 10) / 600 + clearance) * .001;
  return [radius * Math.sin(angle), 1.5 + (line + height) * .001, .009 + radius * Math.cos(angle)];
}

// The underlying traced scalp supplies continuous coverage. Let the ends of
// these overlapping locks thin into it instead of cutting a row of solid tips.
export function featherManeFront(material: MeshStandardMaterial) {
  material.transparent = true;
  material.depthWrite = false;
  material.alphaTest = .012;
  material.forceSinglePass = true;
  const previous = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|mane-front";
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <alphatest_fragment>", `
      float phase = 1190. * vMapUv.x + 2. * sin(18. * vMapUv.y + 27. * vMapUv.x);
      float fiber = .5 + .5 * cos(phase) * (1. - smoothstep(.6, 2.8, fwidth(phase)));
      float edges = smoothstep(.092,.113,vMapUv.x) * (1.-smoothstep(.156,.180,vMapUv.x));
      float ends = 1.-smoothstep(.32,.58,vMapUv.y);
      diffuseColor.a *= edges * ends * mix(1., fiber, smoothstep(.25,.54,vMapUv.y));
      #include <alphatest_fragment>
    `);
  };
  material.needsUpdate = true;
}

export function makeManeFront(headJoint: number) {
  const position: number[] = [], uv: number[] = [], indices: number[] = [];
  const joints: number[] = [], weights: number[] = [];
  const steps = 9;
  // A few curved wisps cross the edge of the denser root layer at uneven intervals.
  const curls = [-.68, -.39, -.18, .055, .34, .61];
  const roots = 39;
  for (let i = 0; i < roots + curls.length; i++) {
    const wisp = i >= roots;
    const wave = Math.sin(i * 2.37);
    const detail = .5 + .5 * Math.cos(i * 1.73);
    const tipAngle = wisp ? curls[i - roots] : (i - 19) * .042 + .014 * wave;
    const temple = MathUtils.smoothstep(Math.abs(tipAngle), .59, .84);
    const sweep = (tipAngle < -.045 ? -1 : 1) * (.18 + .15 * detail) * (1 - .55 * temple);
    const tipHeight = (wisp ? -5.8 : -5.3) + 2.7 * wave;
    const start = position.length / 3;
    for (let row = 0; row <= steps; row++) {
      const t = row / steps;
      const arch = Math.sin(Math.PI * t);
      const bend = wisp ? .068 * Math.sin(5.5 * t) : (.035 + .024 * detail) * Math.sin(t * 4.4 + i * .37);
      const angle = tipAngle + sweep * (1 - t) + bend * arch;
      const height = MathUtils.lerp(21 + 4 * detail, tipHeight, wisp ? 1 - (1 - t) ** 1.4 : t)
        + (wisp ? 2.0 * Math.sin(t * 2 * Math.PI) : 2.3 * arch * wave);
      const width = (wisp ? .014 + .006 * detail : .045 + .014 * detail) * (1 - .85 * MathUtils.smoothstep(t, .60, 1));
      for (let side = -1; side <= 1; side++) {
        const lift = 1.6 + ((wisp ? 4.6 : 3.8) + 1.6 * detail) * arch + (1 - Math.abs(side)) * .55 * arch;
        position.push(...scalpPoint(angle + side * width, height, lift));
        uv.push(.136 + .006 * wave + side * .039, .11 + t * (wisp ? .46 : .475));
        joints.push(headJoint, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
      if (row === 0) continue;
      for (let column = 0; column < 2; column++) {
        const a = start + (row - 1) * 3 + column;
        indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.name = "Loose Curl Mane front strands";
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv3", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(joints, 4));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
