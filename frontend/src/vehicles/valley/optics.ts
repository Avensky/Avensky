import {
  BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, ShaderMaterial, SkinnedMesh, Vector3, type Object3D, type Texture,
} from "three";

export const valleyId = "review-valley-32";
const codes = new Map([["low", 1], ["stop", 4], ["turnL", 6], ["turnR", 7], ["reverse", 11]]);
type Lenses = { atlas: Texture; layout: Float32Array };
const fitted = new WeakMap<BufferGeometry, Lenses>();

// Layout is authored with the vehicle. Rows describe the atlas frame, the two
// projectors, running strip, strip limits, signal, reverse and rear slopes.
function readLayout(rows: unknown) {
  if (!Array.isArray(rows) || rows.length !== 8 || !rows.every(
    row => Array.isArray(row) && row.length === 4 && row.every(Number.isFinite))) return;
  const layout = new Float32Array(rows.flat());
  if (!layout.every(Number.isFinite) || layout[0] <= 0 || layout[1] <= 0 ||
      layout[6] <= 0 || layout[7] <= 0 || layout[10] <= 0 || layout[11] <= 0) return;
  return layout;
}

// The clear covers, housing, roof bar and paint are separate from the mapped
// lamp surfaces. Use only the complete bilateral set in its stock shell frame.
export function measureValleyLamps(root: Object3D) {
  const meshes = new Map<number, Mesh>();
  let rejected = false;
  root.updateWorldMatrix(true, true);
  root.traverseVisible(node => {
    if (!(node instanceof Mesh) || Array.isArray(node.material)) return;
    const code = codes.get(node.material.name);
    if (!code) return;
    if (meshes.has(code) || node instanceof InstancedMesh || node instanceof SkinnedMesh ||
        !(node.material instanceof MeshStandardMaterial) || !node.material.visible) rejected = true;
    meshes.set(code, node);
  });
  if (rejected || meshes.size !== codes.size) return;
  const head = meshes.get(1)!.material as MeshStandardMaterial;
  const atlas = head.map, layout = readLayout(head.userData.lampLayout);
  if (!atlas || !layout) return;
  const local = root.matrixWorld.clone().invert();
  const positions: number[] = [], coords: number[] = [], roles: number[] = [], faces: number[] = [];
  const chambers = new Map<number, number[]>();
  for (const [code, mesh] of meshes) {
    const g: BufferGeometry = mesh.geometry, p = g.attributes.position, uv = g.attributes.uv, idx = g.index;
    if ((mesh.material as MeshStandardMaterial).map !== atlas || p?.itemSize !== 3 ||
        uv?.itemSize !== 2 || p.count !== uv.count || !idx?.count || idx.count % 3 ||
        g.drawRange.start !== 0 || g.drawRange.count < idx.count) return;
    const frame = new Matrix4().multiplyMatrices(local, mesh.matrixWorld);
    const point = new Vector3(), first = roles.length;
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i).applyMatrix4(frame);
      const u = uv.getX(i), v = uv.getY(i);
      if (!Number.isFinite(point.lengthSq() + u + v) || u < 0 || u > 1 || v < 0 || v > 1) return;
      positions.push(point.x, point.y, point.z);
      roles.push(code);
      coords.push(u, v);
    }
    const counts = [0, 0, 0, 0];
    chambers.set(code, counts);
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      if (Math.max(a, b, c) >= p.count ||
          Math.abs((uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a)) -
            (uv.getY(b) - uv.getY(a)) * (uv.getX(c) - uv.getX(a))) < 1e-10) return;
      const x = positions[3 * (first + a)], z = positions[3 * (first + a) + 2];
      for (const j of [a, b, c]) {
        if (positions[3 * (first + j)] * x <= 0 || positions[3 * (first + j) + 2] * z <= 0) return;
        faces.push(first + j);
      }
      const front = z > 0, left = x > 0;
      if ((code === 1 && !front) || ((code === 4 || code === 11) && front) ||
          (code === 6 && !left) || (code === 7 && left)) return;
      counts[(front ? 0 : 2) + (left ? 0 : 1)]++;
    }
  }
  const low = chambers.get(1)!, stop = chambers.get(4)!, back = chambers.get(11)!;
  const left = chambers.get(6)!, right = chambers.get(7)!;
  if (!low[0] || low[0] !== low[1] || !stop[2] || stop[2] !== stop[3] ||
      !back[2] || back[2] !== back[3] || !left[0] || !left[2] ||
      left[0] !== right[1] || left[2] !== right[3]) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("lensRole", new BufferAttribute(new Uint8Array(roles), 1));
  geometry.setAttribute("lensLocal", new BufferAttribute(new Float32Array(coords), 2));
  geometry.setIndex(faces);
  fitted.set(geometry, { atlas, layout });
  return { geometry, headlights: low[0] + low[1], brakes: stop[2] + stop[3] };
}

// One emission pass, owned by the entity. The original textured materials
// remain shared, so releasing the controls and unmounting both restore stock.
export function valleyLensMaterial(geometry: BufferGeometry) {
  const fit = fitted.get(geometry);
  if (!fit) return;
  return new ShaderMaterial({
    name: "Mapped road lamps",
    transparent: true, side: DoubleSide, forceSinglePass: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3,
    uniforms: {
      reversePower: { value: 0 }, lensAtlas: { value: fit.atlas }, lensFrame: { value: fit.layout },
    },
    vertexShader: `
      attribute vec2 lensLocal;
      attribute vec4 lampState;
      varying vec2 atlasUV;
      varying vec4 power;
      void main() {
        atlasUV = lensLocal;
        power = vec4(lampState.xy, position.x > 0. ? lampState.z : lampState.w, step(0.,position.z));
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D lensAtlas;
      uniform vec4 lensFrame[8];
      uniform float reversePower;
      varying vec2 atlasUV;
      varying vec4 power;
      float band(float t, vec2 span) {
        float feather = max(.85, .55*fwidth(t));
        return smoothstep(span.x-feather,span.x+feather,t)*(1.-smoothstep(span.y-feather,span.y+feather,t));
      }
      float projector(vec2 p, vec4 eye, float high) {
        vec2 d = p-eye.xy;
        float radius = length(d)/eye.z;
        float rim = band(radius*eye.z,eye.z*vec2(.89,1.01))*band(d.y,vec2(-eye.w,eye.w));
        float base = band(d.y,eye.w*vec2(.90,1.01))*band(d.x,eye.z*vec2(-.53,.53));
        float core = 1.-smoothstep(.11,.73+high*.23,radius);
        return max(rim,base)+core*core*(1.65+high);
      }
      float bay(vec2 p,vec4 box,float slope) {
        return band(p.x,box.xy)*band(p.y-slope*(p.x-box.x),box.zw);
      }
      void main() {
        vec2 p = atlasUV*lensFrame[0].xy-lensFrame[0].zw;
        float running = step(.5,power.x), high = step(1.5,power.x);
        float flash = step(1.5,power.z);
        vec3 amber = vec3(1.,.24,.009);
        vec3 light;
        if (power.w>.5) {
          vec4 strip = lensFrame[3], limits = lensFrame[4];
          float row = p.y + strip.y*(p.x-strip.x);
          float indicator = band(row,strip.zw)*band(p.x,limits.xy);
          float eyes = projector(p,lensFrame[1],high)+projector(p,lensFrame[2],high);
          eyes *= smoothstep(limits.z,limits.w,row);
          float guide = indicator*(1.-step(.5,power.z));
          light = vec3(.77,.903,1.)*running*(eyes*(1.65+high*2.5)+guide*.54)+amber*flash*indicator*3.8;
        } else {
          vec3 pigment = texture2D(lensAtlas,atlasUV).rgb;
          float red = smoothstep(.045,.68,pigment.r-max(pigment.g,pigment.b));
          float tail = red*(.54*running+3.5*power.y);
          // Keep the wraparound signal and reserve the outer third of the
          // rear-facing clear strip for drivers directly behind the SUV.
          vec4 facing = lensFrame[6];
          float divider = mix(facing.x,facing.y,.34);
          float strip = bay(p,facing,lensFrame[7].y);
          float turn = max(bay(p,lensFrame[5],lensFrame[7].x),strip*(1.-smoothstep(divider-2.,divider,p.x)));
          float white = strip*smoothstep(divider+2.,divider+4.,p.x);
          light = vec3(1.,.014,.004)*tail+amber*flash*turn*3.6+vec3(.88,.945,1.)*reversePower*white*2.65;
        }
        float level = max(light.r,max(light.g,light.b));
        if (level<.005) discard;
        gl_FragColor = vec4(light/level,1.-exp(-level));
        #include <colorspace_fragment>
      }`,
  });
}
