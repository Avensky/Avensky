#!/usr/bin/env node
/** Create a separate private, bounded-error mall collider candidate.
 * Uses the repository-pinned meshoptimizer; no source/private bytes are committed.
 * Usage: node scripts/assets/optimize_shopping_mall_collision.mjs INPUT_DIR OUTPUT_DIR
 * Re-run validate_shopping_mall.py on OUTPUT_DIR before activating the candidate.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {MeshoptSimplifier} from '../../frontend/node_modules/meshoptimizer/index.module.js';

const MAX_ERROR_METRES = 0.005;
const TARGET_RATIO = 0.08;
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [inputArgument, outputArgument] = process.argv.slice(2);
if (!inputArgument || !outputArgument) throw new Error('Specify private input and output directories.');
const input = path.resolve(inputArgument), output = path.resolve(outputArgument);
if (input === output || output === repo || output.startsWith(repo + path.sep)) throw new Error('Use a separate private output directory outside the public repository.');
const read = name => JSON.parse(fs.readFileSync(path.join(input, name), 'utf8'));
const original = read('mall-collision-pieces.json');
const manifest = read('mall-collision-manifest.json');
const catalog = read('mall-placement-colliders.json');
await MeshoptSimplifier.ready;
if (!MeshoptSimplifier.supported) throw new Error('Meshopt simplification is unavailable.');

function bounds(vertices) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const v of vertices) for (let k = 0; k < 3; k++) {min[k] = Math.min(min[k], v[k]); max[k] = Math.max(max[k], v[k]);}
  return {min, max};
}
function compact(piece, indices) {
  const remap = new Map(), vertices = [], faces = [];
  for (let j = 0; j < indices.length; j += 3) {
    const face = [];
    for (let k = 0; k < 3; k++) {
      const old = indices[j+k];
      if (!remap.has(old)) {remap.set(old, vertices.length); vertices.push(piece.vertices[old]);}
      face.push(remap.get(old));
    }
    if (new Set(face).size !== 3) throw new Error('Simplifier produced a degenerate index triplet.');
    faces.push(face);
  }
  return {...piece, vertices, indices: faces};
}

const report = [], pieces = original.pieces.map(piece => {
  const entry = {name: piece.name, sourceNode: piece.sourceNode, role: piece.role, method: piece.method,
    inputTriangles: piece.indices.length, outputTriangles: piece.indices.length,
    inputVertices: piece.vertices.length, outputVertices: piece.vertices.length, reportedErrorMetres: 0, boundsDeltaMetres: 0,
    status: 'retained-exact'};
  report.push(entry);
  // Preserve the support topology and the already minimal independent boxes.
  if (piece.role === 'floor' || piece.method === 'fixture-box' || piece.method === 'measured-tread-ramp' || piece.indices.length < 24) return piece;
  const positions = new Float32Array(piece.vertices.flat()), indices = new Uint32Array(piece.indices.flat());
  const scale = MeshoptSimplifier.getScale(positions, 3);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error(`Invalid simplification scale: ${piece.name}`);
  const targetCount = Math.max(36, Math.floor(indices.length * TARGET_RATIO / 3) * 3);
  const [reduced, relativeError] = MeshoptSimplifier.simplify(indices, positions, 3, targetCount, MAX_ERROR_METRES / scale, ['LockBorder']);
  const error = relativeError * scale;
  if (!Number.isFinite(error) || error > MAX_ERROR_METRES + 1e-7) throw new Error(`Simplifier exceeded its requested error budget: ${piece.name}`);
  if (reduced.length >= indices.length || reduced.length === 0) return piece;
  const candidate = compact(piece, reduced), before = bounds(piece.vertices), after = bounds(candidate.vertices);
  const delta = Math.max(...before.min.map((v, i) => Math.abs(v-after.min[i])), ...before.max.map((v, i) => Math.abs(v-after.max[i])));
  // Keep source extents when QEM would shrink an important extreme too far.
  if (delta > MAX_ERROR_METRES + 1e-6) {entry.status = 'retained-bounds-guard'; entry.rejectedCandidateBoundsDeltaMetres = delta; return piece;}
  Object.assign(entry, {outputTriangles: candidate.indices.length, outputVertices: candidate.vertices.length,
    reportedErrorMetres: error, boundsDeltaMetres: delta, status: 'simplified-lock-border'});
  return candidate;
});

const roles = ['floor', 'walls', 'roof'];
const colliders = roles.map(role => {
  const vertices = [], indices = [];
  for (const p of pieces.filter(p => p.role === role)) {
    const base = vertices.length;
    for (const v of p.vertices) vertices.push(v);
    for (const t of p.indices) indices.push(t.map(i => i + base));
  }
  return {role, vertices, indices};
});
catalog.assets[0].colliders = colliders;
const totals = report.reduce((s, r) => ({inputTriangles:s.inputTriangles+r.inputTriangles,outputTriangles:s.outputTriangles+r.outputTriangles,inputVertices:s.inputVertices+r.inputVertices,outputVertices:s.outputVertices+r.outputVertices}), {inputTriangles:0,outputTriangles:0,inputVertices:0,outputVertices:0});
const summary = {format:'avensky-shopping-mall-collision-optimization',version:1,sourceSha256:original.sourceSha256,
  algorithm:'meshoptimizer 0.25.0 simplify with LockBorder',requestedErrorMetres:MAX_ERROR_METRES,targetRatio:TARGET_RATIO,
  ...totals,triangleReductionFraction:1-totals.outputTriangles/totals.inputTriangles,
  maximumReportedErrorMetres:Math.max(...report.map(r=>r.reportedErrorMetres)),maximumBoundsDeltaMetres:Math.max(...report.map(r=>r.boundsDeltaMetres)),
  exactPieces:report.filter(r=>r.status.startsWith('retained')).length,simplifiedPieces:report.filter(r=>r.status==='simplified-lock-border').length,
  limitations:['Reported QEM error is the simplifier metric; it is not an independently measured Hausdorff bound.','Floor/plaza surfaces, measured walking ramps and fixture boxes remain exact.','Activation requires fresh actual-geometry probes and runtime tests.'],pieces:report};
fs.mkdirSync(output, {recursive:true});
const write = (name, value, pretty=false) => fs.writeFileSync(path.join(output,name),JSON.stringify(value,null,pretty?2:undefined)+'\n');
write('mall-collision-pieces.json',{...original,pieces});
write('mall-placement-colliders.json',catalog);
manifest.collisionTriangles=totals.outputTriangles;
manifest.mergedCollisionTriangles=colliders.reduce((s,p)=>s+p.indices.length,0);
manifest.optimization={algorithm:summary.algorithm,requestedErrorMetres:MAX_ERROR_METRES,maximumReportedErrorMetres:summary.maximumReportedErrorMetres,maximumBoundsDeltaMetres:summary.maximumBoundsDeltaMetres};
for (const node of manifest.nodes) if (Number.isInteger(node.collisionPiece)) node.collisionTriangles=pieces[node.collisionPiece].indices.length;
write('mall-collision-manifest.json',manifest,true);

function writeGlb() {
  const views=[],accessors=[],meshes=[],nodes=[],binary=[];
  let byteLength=0;
  const colours=[[.1,.7,.38,1],[.15,.4,.95,1],[.7,.3,.8,1]];
  function add(array,target,type,componentType) {
    const bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength);
    views.push({buffer:0,byteOffset:byteLength,byteLength:bytes.length,target});binary.push(bytes);byteLength+=bytes.length;
    const accessor={bufferView:views.length-1,componentType,count:type==='VEC3'?array.length/3:array.length,type};
    if(type==='VEC3'){const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<array.length;i++){const k=i%3;min[k]=Math.min(min[k],array[i]);max[k]=Math.max(max[k],array[i]);}Object.assign(accessor,{min,max});}
    accessors.push(accessor);return accessors.length-1;
  }
  for(const p of pieces){
    const position=add(new Float32Array(p.vertices.flat()),34962,'VEC3',5126),index=add(new Uint32Array(p.indices.flat()),34963,'SCALAR',5125);
    meshes.push({name:p.name,primitives:[{attributes:{POSITION:position},indices:index,material:roles.indexOf(p.role)}]});
    nodes.push({name:p.name,mesh:meshes.length-1,extras:{collisionRole:p.role,sourceNode:p.sourceNode}});
  }
  const doc={asset:{version:'2.0',generator:'Avensky bounded mall collision candidate'},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,bufferViews:views,accessors,buffers:[{byteLength}],materials:roles.map((r,i)=>({name:r,doubleSided:true,pbrMetallicRoughness:{baseColorFactor:colours[i],metallicFactor:0,roughnessFactor:1}}))};
  let js=Buffer.from(JSON.stringify(doc));js=Buffer.concat([js,Buffer.alloc((4-js.length%4)%4,32)]);
  const bin=Buffer.concat(binary),head=Buffer.alloc(20),binHead=Buffer.alloc(8);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+js.length+bin.length,8);head.writeUInt32LE(js.length,12);head.writeUInt32LE(0x4e4f534a,16);
  binHead.writeUInt32LE(bin.length,0);binHead.writeUInt32LE(0x004e4942,4);
  fs.writeFileSync(path.join(output,'shopping-mall-collision.glb'),Buffer.concat([head,js,binHead,bin]));
}
writeGlb();
summary.inputCatalogBytes=fs.statSync(path.join(input,'mall-placement-colliders.json')).size;
summary.outputCatalogBytes=fs.statSync(path.join(output,'mall-placement-colliders.json')).size;
summary.outputCatalogSha256=createHash('sha256').update(fs.readFileSync(path.join(output,'mall-placement-colliders.json'))).digest('hex');
write('mall-collision-optimization.json',summary,true);
console.log(JSON.stringify(Object.fromEntries(Object.entries(summary).filter(([k])=>k!=='pieces')),null,2));
