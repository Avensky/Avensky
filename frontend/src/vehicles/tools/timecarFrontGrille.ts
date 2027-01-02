import {
  BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

function matches(mesh: Mesh, anchors: readonly (readonly [number, number, number, number])[]) {
  const p = mesh.geometry.attributes.position;
  return anchors.every(([i, x, y, z]) =>
    Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z) < .0004);
}

// Fit a shallow, raked grille cassette to the original central black panel.
// The old panel is uneven and contains a coincident triangle pair. The new
// continuous backing covers that pair without altering the shared Coloured
// index stream required by the steering, doors and existing lamp surfaces.
const rows = [
  // y, half-width, front depth (metres; +Z towards nose)
  [-.010, .323, 2.077],
  [-.018, .332, 2.082],
  [-.050, .332, 2.095],
  [-.087, .332, 2.111],
  [-.103, .331, 2.119],
  [-.123, .326, 2.116],
] as const;

function depth(y: number) {
  for (let i = 1; i < rows.length; i++) {
    const [high, , a] = rows[i - 1], [low, , b] = rows[i];
    if (y >= low) return a + (b - a) * (high - y) / (high - low);
  }
  return rows[rows.length - 1][2];
}

function grilleBacking() {
  const points: number[] = [], indices: number[] = [];
  for (const [y, half, z] of rows) points.push(-half, y, z, half, y, z);
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  // Side returns sink into the old black panel; no floating edge at oblique
  // views. Keep separate normals at the fold rather than smoothing the lip.
  const edge = [
    ...rows.map(([y, half, z]) => [-half, y, z] as const),
    ...[...rows].reverse().map(([y, half, z]) => [half, y, z] as const),
  ];
  for (let i = 0; i < edge.length; i++) {
    const [ax, ay, az] = edge[i], [bx, by, bz] = edge[(i + 1) % edge.length];
    const a = points.length / 3;
    points.push(ax, ay, az, bx, by, bz, bx, by, 2.032, ax, ay, 2.032);
    indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function fitTimecarFrontGrille(mesh: Mesh) {
  if (mesh.name !== "Mesh046_2" || mesh.geometry.attributes.position?.count !== 15957 ||
      mesh.geometry.index?.count !== 28500 || !matches(mesh, [
    [8458, .3368745, -.0981973, 2.1062765],
    [8469, -.3430793, -.0133320, 2.0732589],
    [8476, 0, -.0987132, 2.1150465],
  ])) return;
  const backing = new Mesh(grilleBacking(), new MeshStandardMaterial({
    color: 0x191d20, metalness: .08, roughness: .76,
  }));
  backing.name = "timecar-front-grille-backing";
  // Five physically separate rounded metal fins, merged into one draw.
  // All stay inboard of the headlamps and behind the bumper's front edge.
  const fins = [-.025, -.047, -.069, -.091, -.113].map((y, i) => {
    const back = depth(y) - .011, front = depth(y) + .008;
    const width = i === 0 || i === 4 ? .638 : .650;
    const geometry = new RoundedBoxGeometry(width, .010, front - back, 2, .0018);
    geometry.translate(0, y, (front + back) / 2);
    return geometry;
  });
  const geometry = mergeGeometries(fins);
  for (const fin of fins) fin.dispose();
  if (!geometry) {
    backing.geometry.dispose();
    backing.material.dispose();
    return;
  }
  const louvers = new Mesh(geometry, new MeshStandardMaterial({
    color: 0x444b50, metalness: .46, roughness: .43,
  }));
  louvers.name = "timecar-front-grille-louvers";
  mesh.add(backing, louvers);
  return () => {
    backing.removeFromParent();
    louvers.removeFromParent();
    backing.geometry.dispose();
    louvers.geometry.dispose();
    backing.material.dispose();
    louvers.material.dispose();
  };
}

// The front lower intake has just six triangles and a high-frequency tiled
// alpha/normal atlas. Keep the original map reference and exact opening, but
// shade a consistent staggered perforation instead of sampling the noisy
// tile. Holes reveal the original recessed radiator at inspection distance;
// minified holes fade into the screen's charcoal average instead of moiré.
export function fitTimecarFrontIntake(mesh: Mesh, material: MeshStandardMaterial) {
  if (mesh.name !== "Mesh046_6" || mesh.geometry.attributes.position?.count !== 8 ||
      mesh.geometry.index?.count !== 18 || !matches(mesh, [
    [0, .4734760, -.3882179, 1.9140959],
    [3, .4521475, -.3163136, 1.9145583],
    [5, -.4578119, -.4024369, 1.9139802],
  ])) return;
  material.color.set(0x505961);
  material.roughness = .66;
  material.metalness = .33;
  material.normalMap = null;
  material.alphaToCoverage = true;
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|timecar-front-intake";
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    shader.vertexShader = "varying vec2 timecarIntakePoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n timecarIntakePoint = position.xy;");
    shader.fragmentShader = "varying vec2 timecarIntakePoint;\n" + shader.fragmentShader.replace(
      "#include <map_fragment>", `{
        // Derivatives are taken before fract so cell boundaries do not
        // produce excessively broad edge filtering.
        vec2 tcIntakeGrid = timecarIntakePoint / vec2(.013, .012);
        float tcIntakePixel = max(fwidth(tcIntakeGrid.x), fwidth(tcIntakeGrid.y));
        tcIntakeGrid.x += .5 * mod(floor(tcIntakeGrid.y), 2.);
        float tcIntakeDistance = length((fract(tcIntakeGrid)-.5)*vec2(1., .92));
        float tcIntakeAA = clamp(tcIntakePixel*.7, .015, .15);
        float tcIntakeHole = 1.-smoothstep(.29-tcIntakeAA, .29+tcIntakeAA, tcIntakeDistance);
        float tcIntakeFade = smoothstep(.12, .45, tcIntakePixel);
        diffuseColor.a *= 1.-tcIntakeHole*(1.-tcIntakeFade);
        diffuseColor.rgb *= mix(1., .70, tcIntakeFade);
      }`);
  };
}
