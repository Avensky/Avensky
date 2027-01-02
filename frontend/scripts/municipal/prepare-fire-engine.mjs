// CC0 1.0 by Tevy. Source https://tevy.dev/models/fire-engine/v1/lod0.glb
// Run with Node 24 in the frontend workspace after installing its locked dependencies.
// node scripts/municipal/prepare-fire-engine.mjs /path/to/lod0.glb /path/to/fire-engine.glb
import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getBounds, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { tangents, unweld, weld } from '@gltf-transform/functions'
import { MeshoptDecoder } from 'meshoptimizer'
import * as Mikk from 'three/examples/jsm/libs/mikktspace.module.js'
import sharp from 'sharp'

const [input, output] = process.argv.slice(2)
if (!input || !output || input === output) throw Error('expected input and new output paths')
const hash = data => createHash('sha256').update(data).digest('hex')
const source = readFileSync(input)
if (hash(source) !== '66c0785638ed167d8eeb398b915b68a9a8f4103acd86ec9523f3cf3e69dbb4fe')
  throw Error('The fire engine source changed. Review the texture encodings and triangle selections.')

// Three ships the Basis transcoder as a UMD script in its ES module package.
// Load that installed script as CommonJS and supply its matching WASM binary.
async function getTranscoder() {
  const js = new URL(import.meta.resolve('three/examples/jsm/libs/basis/basis_transcoder.js'))
  const folder = mkdtempSync(join(tmpdir(), 'tevy-basis-'))
  try {
    const file = join(folder, 'basis.cjs')
    copyFileSync(js, file)
    const init = createRequire(import.meta.url)(file)
    const module = await init({ wasmBinary: readFileSync(new URL('basis_transcoder.wasm', js)) })
    module.initializeBasis()
    return module
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const basis = await getTranscoder()
await MeshoptDecoder.ready
sharp.concurrency(1)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const doc = await io.readBinary(source)
const root = doc.getRoot()
for (const tx of root.listTextures()) {
  if (tx.getMimeType() !== 'image/ktx2') throw Error('expected embedded KTX2 textures')
  const file = new basis.KTX2File(tx.getImage())
  try {
    const width = file.getWidth(), height = file.getHeight()
    if (!width || !height || width > 4096 || height > 4096 || !file.startTranscoding())
      throw Error('invalid KTX2')
    const rgba32 = 13
    const pixels = new Uint8Array(file.getImageTranscodedSizeInBytes(0, 0, 0, rgba32))
    if (pixels.length !== width * height * 4 || !file.transcodeImage(pixels, 0, 0, 0, rgba32, 0, -1, -1))
      throw Error('failed to transcode ' + tx.getName())
    const image = sharp(pixels, { raw: { width, height, channels: 4 } })
    if (!file.getHasAlpha()) image.removeAlpha()
    tx.setImage(await image.png({ compressionLevel: 6 }).toBuffer()).setMimeType('image/png')
  } finally {
    file.close()
    file.delete()
  }
}
for (const ext of root.listExtensionsUsed()) {
  if (['KHR_texture_basisu', 'EXT_meshopt_compression'].includes(ext.extensionName)) ext.dispose()
}
await orient(doc)
let triangles = 0
for (const node of root.listNodes()) {
  for (const p of node.getMesh()?.listPrimitives() ?? []) triangles += p.getIndices().getCount() / 3
}
if (triangles !== 72442 || root.listTextures().length !== 4) throw Error('unexpected output geometry or materials')
root.getAsset().copyright = 'CC0 1.0, https://tevy.dev'
const bytes = await io.writeBinary(doc)
writeFileSync(output, bytes, { flag: 'wx' })
console.log({ triangles, bytes: bytes.length, sha256: hash(bytes) })

async function orient(doc) {
 const root=doc.getRoot(),scene=root.listScenes()[0],vehicle=scene.listChildren()[0]
 const {min,max}=getBounds(scene)
 console.log('source',min,max)
 if (vehicle.getName()!=='fire-engine'||Math.abs(min[1]+.012)>.001) throw Error('verify donor geometry')
 const origin=min.map((v,i)=>i===1?v:(v+max[i])/2)
 for (const n of vehicle.listChildren())n.setTranslation(n.getTranslation().map((v,i)=>v-origin[i]))
 const flip=(name)=>name.replace(/^((?:door|wheel)_[FMR]|lift_ram_|shutter_)([LR])(?=[_1-6]|$)/,(_m,prefix,side)=>prefix+(side==='L'?'R':'L'))
 for (const n of [...root.listNodes(), ...root.listMeshes()])n.setName(flip(n.getName()))
 const glass=root.listMaterials().find(m=>m.getName()==='glass')
 glass.setAlphaMode('BLEND').setBaseColorFactor([.09,.14,.17,.32])
 root.listExtensionsUsed().find(e=>e.extensionName==='KHR_materials_transmission')?.dispose()
 // Use MikkTSpace once at conversion, with standard glTF tangent W.
 // The Tevy payload has normalized BYTE normals and SHORT positions.
 await Mikk.ready
 await doc.transform(unweld())
 splitStabilizers(doc, vehicle)
 clearFrontTires(vehicle)
 await doc.transform(tangents({
    generateTangents:(pos,norm,uv)=>Mikk.generateTangents(pos.map(n=>n/32767), norm.map(n=>Math.max(-1,n/127)),uv.map(n=>n/65535))
 }))
 for(const mesh of root.listMeshes())for(const p of mesh.listPrimitives()){
  const a=p.getAttribute('TANGENT'); if(!a)continue
  if(!p.getMaterial()?.getNormalTexture()){a.dispose();continue}
  const values=a.getArray()
  const quantized=new Int8Array(values.length)
  for(let i=0;i<values.length;i+=4){
   const l=Math.hypot(values[i],values[i+1],values[i+2])
   if(!(l>.1&&l<2))throw Error('invalid tangent')
   for(let n=0;n<3;n++)quantized[i+n]=Math.round(127*values[i+n]/l)
   quantized[i+3]=Math.sign(values[i+3])*127
  }
  a.setArray(quantized).setNormalized(true)
 }
 await doc.transform(weld())
 console.log('centered',getBounds(scene))
}

// Split the four pads and four piston shafts while the model is unwelded.
// Bounds are in the centered, grounded frame. Keep every authored vertex,
// material and UV. Use the pad bottoms and barrel ends as local pivots.
function splitStabilizers(doc, vehicle) {
  function separate(name, nodeName, material, lower, upper, triangles, topPivot) {
    const src = vehicle.listChildren().find(n => n.getName() === nodeName)
    const p = src.getMesh().listPrimitives().find(p => p.getMaterial().getName() === material)
    const position = p.getAttribute('POSITION')
    const origin = src.getTranslation(), scale = src.getScale()
    const inside = i => {
      const [x, y, z] = position.getElement(i, []).map((v, k) => origin[k] + scale[k] * v)
      return Math.abs(Math.abs(x) - 1.07) < .18 && y >= lower && y <= upper &&
        (Math.abs(z - 2.4175) < .18 || Math.abs(z + 4.0125) < .18)
    }
    const selected = new Set()
    for (let i = 0; i < position.getCount(); i += 3)
      if (inside(i) && inside(i + 1) && inside(i + 2)) selected.add(i / 3)
    if (p.getIndices() || selected.size !== triangles) throw Error('unexpected stabilizer geometry')
    const part = doc.createPrimitive().setMaterial(p.getMaterial())
    for (const k of p.listSemantics()) {
      const a = p.getAttribute(k), values = a.getArray()
      const keep = (_, index) => selected.has(Math.floor(index / (3 * a.getElementSize())))
      part.setAttribute(k, a.clone().setArray(values.filter(keep)))
      a.setArray(values.filter((v, i) => !keep(v, i)))
    }
    const child = doc.createNode(name + '_mesh').setMesh(doc.createMesh(name + '_mesh').addPrimitive(part))
      .setTranslation(origin).setScale(scale)
    const { min, max } = getBounds(child)
    const y = topPivot ? max[1] : min[1]
    const pivot = doc.createNode(name).setTranslation([0, y, 0])
    child.setTranslation([origin[0], origin[1] - y, origin[2]])
    pivot.addChild(child)
    vehicle.addChild(pivot)
    return { pivot, height: max[1] - min[1], y }
  }
  const pads = separate('stabilizer_pads', 'body', 'fire-engine_body0', .17, .214, 432, false)
  const rods = separate('stabilizer_shafts', 'fittings', 'chrome', .21, .295, 176, true)
  rods.pivot.setExtras({ shaftLength: rods.height })
  console.log('travel',pads.y, 'shaft',rods.height,'anchor',rods.y)
}

// Two step assemblies were placed directly through the front tires.
// Keep the real forward bumper footholds, shorten the rear cab steps
// to the mudguard, and omit only the duplicate through-wheel steps.
function clearFrontTires(vehicle) {
  const body = vehicle.listChildren().find(n => n.getName() === 'body')
  const p = body.getMesh().listPrimitives()[0]
  const pos = p.getAttribute('POSITION')
  const trans = body.getTranslation(), scale = body.getScale()
  function step(i) {
    const [x,y,z] = pos.getElement(i, []).map((v,k) => trans[k] + scale[k]*v)
    // The rounded bumper has 40 mm corner radii. Recess its inner
    // surface while preserving the grille edge and front lamps.
    const bevel = Math.hypot(Math.max(0, Math.abs(x) - 1.23), Math.max(0, .672-y, y-.952),
      Math.max(0, 4.8575-z, z-5.1875))
    if (Math.abs(x)>1.225 && Math.abs(bevel-.04)<.001) return 'bumper'
    if (Math.abs(x) < .945 || Math.abs(x) > 1.235 || y < .435 || y > 1.155) return
    return z > 3.95 && z < 4.79 ? 'front' : z > 3.03 && z < 3.83 ? 'rear' : undefined
  }
  const remove = new Set(), shorten = new Set(), bumper = new Set()
  for (let i = 0; i < pos.getCount(); i += 3) {
    const group = step(i)
    if (!group || step(i+1) !== group || step(i+2) !== group) continue
    if (group === 'bumper') { if (i/3>=15380 && i/3<=15487) bumper.add(i/3) }
    else if (group === 'front') remove.add(i/3)
    else shorten.add(i/3)
  }
  console.log('step faces',remove.size,shorten.size,bumper.size)
  if (remove.size !== 480 || shorten.size !== 480 || bumper.size!==108) throw Error('unexpected stair geometry')
  for (const face of [...shorten,...bumper]) {
    for (let i = 3*face; i < 3*face + 3; i++) {
      const v = pos.getElement(i, [])
      const z = v[2]*scale[2] + trans[2]
      const corrected = bumper.has(face) ? 5.2275 + .85*(z - 5.2275) : 3.05 + .78*(z - 3.05)
      v[2] = (corrected - trans[2])/scale[2]
      pos.setElement(i, v)
    }
  }
  for (const a of p.listAttributes()) {
    const stride = 3 * a.getElementSize()
    a.setArray(a.getArray().filter((_,i) => !remove.has(Math.floor(i / stride))))
  }
}
