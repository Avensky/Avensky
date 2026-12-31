// Survey a matching pair of original-coordinate Y-up exports. The props bake
// joins nearby tanks, and its node pivots are shared across the city.
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import { Box3, Matrix4, Quaternion, Vector3 } from 'three';

const defaultIndex = fileURLToPath(new URL('../../docs/examples/Downtown_Placements.json', import.meta.url));
const round = value => Math.round(value * 100) / 100;
const usage = 'node scripts/survey-downtown-rooftops.mjs --props downtown.glb --buildings original-blocks.glb --same-source-frame [--placements index.json] [--tolerance source-units]';

let decoder;
function nodeMatrix(node) {
  if (node.matrix) return new Matrix4().fromArray(node.matrix);
  return new Matrix4().compose(
    new Vector3(...(node.translation ?? [0, 0, 0])),
    new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
    new Vector3(...(node.scale ?? [1, 1, 1])),
  );
}

function overlapsXZ(a, b) {
  return a.min.x <= b.max.x && a.max.x >= b.min.x && a.min.z <= b.max.z && a.max.z >= b.min.z;
}

// Keep the full scene's bounds for coverage, but hydrate only triangle
// positions and indices whose world bounds could contain a sampled foot.
// The glTF reader allocates omitted bufferViews as zeroed accessor arrays:
// remove unused accessors too, particularly in the six-million-vertex bake.
function selectGeometry(input, allowedNames, regions) {
  const json = input.json;
  const bounds = new Box3();
  const active = new Set();
  const scene = json.scenes[json.scene ?? 0];
  if (!scene) throw Error('Expected a GLB scene.');
  function visit(index, parent) {
    const node = json.nodes[index];
    const world = parent.clone().multiply(nodeMatrix(node));
    if (node.mesh !== undefined && (!allowedNames || allowedNames.has(node.name))) {
      for (const primitive of json.meshes[node.mesh].primitives) {
        if ((primitive.mode ?? 4) !== 4) continue;
        const position = json.accessors[primitive.attributes.POSITION];
        if (!position) continue;
        if (position.min && position.max) {
          const box = new Box3(new Vector3(...position.min), new Vector3(...position.max)).applyMatrix4(world);
          bounds.union(box);
          if (regions && !regions.some(region => overlapsXZ(box, region))) continue;
        }
        active.add(primitive);
      }
    }
    for (const child of node.children ?? []) visit(child, world);
  }
  for (const root of scene.nodes ?? []) visit(root, new Matrix4());

  const accessors = [];
  const remap = new Map();
  function keepAccessor(oldIndex) {
    if (!remap.has(oldIndex)) {
      remap.set(oldIndex, accessors.length);
      accessors.push(json.accessors[oldIndex]);
    }
    return remap.get(oldIndex);
  }
  for (const mesh of json.meshes) {
    mesh.primitives = mesh.primitives.filter(p => active.has(p));
    for (const p of mesh.primitives) {
      p.attributes = { POSITION: keepAccessor(p.attributes.POSITION) };
      if (p.indices !== undefined) p.indices = keepAccessor(p.indices);
      const draco = p.extensions?.KHR_draco_mesh_compression;
      if (draco) draco.attributes = { POSITION: draco.attributes.POSITION };
      delete p.targets;
    }
  }
  json.accessors = accessors;
  json.materials = json.materials?.map(({ name }) => ({ name }));
  // This is a static geometry survey. Avoid allocating or decoding texture,
  // animation and skin buffers. BufferView indices remain valid as authored.
  delete json.textures;
  delete json.images;
  delete json.animations;
  delete json.skins;
  for (const node of json.nodes) delete node.skin;
  return bounds;
}

async function readGeometry(io, path, allowedNames, regions) {
  const input = await io.readAsJSON(path);
  const sceneBounds = selectGeometry(input, allowedNames, regions);
  const root = (await io.readJSON(input)).getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const geometry = [];
  scene.traverse(node => {
    const matrix = new Matrix4().fromArray(node.getWorldMatrix());
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const positions = primitive.getAttribute('POSITION');
      const bounds = new Box3();
      const element = [];
      const point = new Vector3();
      const vertices = [];
      const coordinates = regions ? new Float64Array(positions.getCount() * 3) : undefined;
      for (let i = 0; i < positions.getCount(); i++) {
        point.fromArray(positions.getElement(i, element)).applyMatrix4(matrix);
        if (coordinates) point.toArray(coordinates, i * 3);
        else vertices.push(point.clone());
        bounds.expandByPoint(point);
      }
      geometry.push({ name: node.getName(), material: primitive.getMaterial()?.getName(), vertices, coordinates, bounds, indices: primitive.getIndices()?.getArray() });
    }
  });
  if (regions && !sceneBounds.isEmpty()) geometry.push({ vertices: [], bounds: sceneBounds });
  return geometry;
}

function clusters(points, radius) {
  const remaining = new Set(points);
  const groups = [];
  for (const first of remaining) {
    remaining.delete(first);
    const group = [first];
    for (const point of group) {
      for (const other of remaining) {
        if (Math.hypot(point.x - other.x, point.z - other.z) > radius) continue;
        group.push(other);
        remaining.delete(other);
      }
    }
    groups.push(group);
  }
  return groups;
}

// The Downtown tank has a drain below its four load-bearing feet. Find the
// first near-level set of four spatially separated pads around the centre.
// An unfamiliar or ambiguous base is left for the artist to inspect.
export function tankFeet(vertices, sourceCenter) {
  if (!vertices.length) return null;
  const bounds = new Box3().setFromPoints(vertices);
  const dimensions = bounds.getSize(new Vector3());
  const width = Math.min(dimensions.x, dimensions.z);
  const height = dimensions.y;
  if (width <= 0 || height <= 0) return null;
  const center = bounds.getCenter(new Vector3());
  if (center.distanceTo(new Vector3(...sourceCenter)) > Math.min(width, height) * 0.03) return null;
  const low = vertices.filter(point => point.y <= bounds.min.y + height * 0.12).sort((a, b) => a.y - b.y);
  for (let start = 0; start < low.length;) {
    let end = start + 1;
    while (end < low.length && low[end].y - low[start].y <= height * 0.0008) end++;
    const groups = clusters(low.slice(start, end), width * 0.085);
    start = end;
    if (groups.length !== 4) continue;
    const feet = groups.map(group => {
      const unique = [...new Map(group.map(point => [point.toArray().join(','), point])).values()];
      const centroid = new Box3().setFromPoints(unique).getCenter(new Vector3());
      return { centroid, samples: unique };
    });
    const span = new Box3().setFromPoints(feet.map(foot => foot.centroid));
    if (feet.some(foot => foot.samples.length < 3 || Math.hypot(foot.centroid.x - center.x, foot.centroid.z - center.z) < width * 0.16)) continue;
    if (span.min.x >= center.x - width * 0.12 || span.max.x <= center.x + width * 0.12 ||
        span.min.z >= center.z - width * 0.12 || span.max.z <= center.z + width * 0.12) continue;
    return { feet, height };
  }
  return null;
}

function containsXZ(box, point) {
  return point.x >= box.min.x && point.x <= box.max.x && point.z >= box.min.z && point.z <= box.max.z;
}

// Project the triangle onto XZ, then interpolate the exact surface height.
// Double-sided tests include roofs exported with reversed normals.
function surfaceHeight(a, b, c, point) {
  const bx = b.x - a.x, bz = b.z - a.z, by = b.y - a.y;
  const cx = c.x - a.x, cz = c.z - a.z, cy = c.y - a.y;
  const det = bx * cz - bz * cx;
  if (!det || Math.abs(det) < 0.6 * Math.hypot(by * cz - bz * cy, det, bx * cy - by * cx)) return null;
  const px = point.x - a.x, pz = point.z - a.z;
  const u = (px * cz - pz * cx) / det, v = (bx * pz - bz * px) / det;
  if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) return null;
  return a.y + u * by + v * cy;
}

function nearestSurfaces(points, buildings) {
  const result = points.map(() => null);
  const pointA = new Vector3(), pointB = new Vector3(), pointC = new Vector3();
  for (const { vertices, coordinates, bounds, indices, name, material } of buildings) {
    const samples = points.map((point, i) => ({ point, i })).filter(({ point }) => containsXZ(bounds, point));
    if (!samples.length) continue;
    const count = indices?.length ?? (coordinates ? coordinates.length / 3 : vertices.length);
    for (let k = 0; k + 2 < count; k += 3) {
      const ai = indices?.[k] ?? k, bi = indices?.[k + 1] ?? k + 1, ci = indices?.[k + 2] ?? k + 2;
      const a = coordinates ? pointA.fromArray(coordinates, ai * 3) : vertices[ai];
      const b = coordinates ? pointB.fromArray(coordinates, bi * 3) : vertices[bi];
      const c = coordinates ? pointC.fromArray(coordinates, ci * 3) : vertices[ci];
      const minX = Math.min(a.x, b.x, c.x), maxX = Math.max(a.x, b.x, c.x);
      const minZ = Math.min(a.z, b.z, c.z), maxZ = Math.max(a.z, b.z, c.z);
      for (const { point, i } of samples) {
        if (point.x < minX || point.x > maxX || point.z < minZ || point.z > maxZ) continue;
        const y = surfaceHeight(a, b, c, point);
        if (y === null) continue;
        const gap = point.y - y;
        if (!result[i] || Math.abs(gap) < Math.abs(result[i].gap)) result[i] = { gap, surface: name, material };
      }
    }
  }
  return result;
}

function readFeet(feet, tolerance, buildings) {
  return feet.map(({ centroid, samples }) => {
    const closest = nearestSurfaces([...samples, centroid], buildings);
    const hits = closest.filter(Boolean);
    const gaps = hits.map(hit => hit.gap);
    const contactSamples = gaps.filter(gap => Math.abs(gap) <= tolerance).length;
    return {
      position: centroid.toArray().map(round),
      samples: closest.length,
      contactSamples,
      missingSamples: closest.length - hits.length,
      gapRange: hits.length ? [round(Math.min(...gaps)), round(Math.max(...gaps))] : null,
      surfaces: [...new Set(hits.map(hit => hit.surface))],
      materials: [...new Set(hits.map(hit => hit.material).filter(Boolean))],
      // A road, balcony or interior floor can intersect the same vertical ray.
      // Keep its measured separation but reserve roof classifications for
      // surfaces explicitly named by the artist in one of the two exports.
      verifiedRoofSamples: hits.filter(hit => /(?:^|[^a-z])roof(?:[^a-z]|plaster|$)/i.test(hit.material || hit.surface)).length,
      allAbove: hits.length === closest.length && gaps.every(gap => gap > tolerance),
      allBelow: hits.length === closest.length && gaps.every(gap => gap < -tolerance),
    };
  });
}

export function survey(tanks, props, buildings, tolerance) {
  if (!tanks.length || !buildings.length) throw Error('WaterTank placements and building triangle geometry are required.');
  const bounds = buildings.reduce((box, p) => box.union(p.bounds), new Box3());
  const records = [];
  for (const [batch, placements] of Map.groupBy(tanks, p => p.batch)) {
    const groups = placements.map(() => []);
    const centers = placements.map(p => new Vector3(...p.sourceCenter));
    for (const primitive of props.filter(p => p.name === batch)) {
      for (const vertex of primitive.vertices) {
        let nearest = 0;
        for (let i = 1; i < centers.length; i++) {
          if (vertex.distanceToSquared(centers[i]) < vertex.distanceToSquared(centers[nearest])) nearest = i;
        }
        groups[nearest].push(vertex);
      }
    }
    for (const [index, placement] of placements.entries()) {
      const id = placement.source;
      const model = tankFeet(groups[index], placement.sourceCenter);
      if (!model) { records.push({ id, status: 'unresolved-base-or-index' }); continue; }
      const samples = model.feet.flatMap(foot => foot.samples);
      const covered = samples.filter(point => containsXZ(bounds, point)).length;
      if (covered < samples.length) {
        records.push({ id, status: covered ? 'excerpt-edge' : 'outside-excerpt' });
        continue;
      }
      const threshold = tolerance ?? model.height * 0.005;
      const feet = readFeet(model.feet, threshold, buildings);
      let status = 'mixed-support';
      if (feet.some(foot => foot.verifiedRoofSamples < foot.samples - foot.missingSamples)) status = 'unverified-surface-role';
      else if (feet.every(foot => foot.contactSamples === foot.samples)) status = 'contact';
      else if (feet.every(foot => foot.allAbove)) status = 'gap';
      else if (feet.every(foot => foot.allBelow)) status = 'surface-above-feet';
      else if (feet.every(foot => foot.missingSamples === foot.samples)) status = 'no-surface-in-export';
      records.push({ id, status, tolerance: round(threshold), feet });
    }
  }
  return { coordinateSystem: 'Shared original GLB world coordinates (Y up). Distances are source units. Positive gap means feet above surface.', records };
}

export async function surveyFiles(propsPath, buildingsPath, placements, tolerance) {
  const tanks = placements.filter(p => p.family === 'WaterTank');
  if (!tanks.every(p => p.source && p.batch && p.sourceCenter?.length === 3 && p.sourceCenter.every(Number.isFinite))) throw Error('Invalid WaterTank placement index.');
  await MeshoptDecoder.ready;
  decoder ??= draco.createDecoderModule();
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await decoder, 'meshopt.decoder': MeshoptDecoder,
  });
  const props = await readGeometry(io, propsPath, new Set(tanks.map(p => p.batch)));
  const buildings = await readGeometry(io, buildingsPath, undefined, props.map(p => p.bounds));
  return survey(tanks, props, buildings, tolerance);
}

async function main() {
  const { values } = parseArgs({ options: {
    props: { type: 'string' }, buildings: { type: 'string' }, placements: { type: 'string', default: defaultIndex },
    'same-source-frame': { type: 'boolean' }, tolerance: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (values.help) { console.log(usage); return; }
  if (!values.props || !values.buildings || !values['same-source-frame']) {
    throw Error('Supply both original-coordinate GLBs. Centered or differently scaled exports require registration before use.\n' + usage);
  }
  const tolerance = values.tolerance === undefined ? undefined : Number(values.tolerance);
  if (tolerance !== undefined && (!Number.isFinite(tolerance) || tolerance < 0)) throw Error('Tolerance must be nonnegative and finite.');
  const index = JSON.parse(await readFile(values.placements, 'utf8'));
  const report = await surveyFiles(values.props, values.buildings, index.placements, tolerance);
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
