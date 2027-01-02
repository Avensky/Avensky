import assert from 'node:assert/strict';
import test from 'node:test';
import { NoColorSpace, SRGBColorSpace, Texture } from 'three';
import { WebGLTextures } from 'three/src/renderers/webgl/WebGLTextures.js';
import { WebGLProperties } from 'three/src/renderers/webgl/WebGLProperties.js';
import { prepareRoadTextureSources, prepareUnderbustTextureSources } from '../src/assets/roadTextureSources.ts';
import { baselineTextureImages, embeddedTextureImages } from '../src/assets/embeddedTextureImages.ts';

async function shareRoadTextureSources(parser) {
  const pool = prepareRoadTextureSources(parser);
  if (!pool) return;
  const texture = parser.associations.keys().next().value;
  await pool.start(0, Promise.resolve(texture));
  pool.apply();
}

class RoadImage {
  constructor(id) { this.src = 'blob:' + id; }
  complete = true;
  naturalWidth = 16;
  naturalHeight = 16;
  width = 16;
  height = 16;
}

function parser(texture, tag = 128, opts = {}) {
  const bytes = new Uint8Array(24), data = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('RIFF'));
  data.setUint32(4, 16, true);
  bytes.set(new TextEncoder().encode('WEBP' + (opts.chunk ?? 'VP8 ')), 8);
  data.setUint32(16, 4, true);
  bytes[20] = tag;
  return {
    options: {path: opts.path ?? '/__staging-assets/release/models/roads/Road_Narrow_Oneway/'},
    json: {textures: [{extensions: {EXT_texture_webp: {source: 0}}}],
      images: [{name: opts.name ?? 'asphalt_01_BC', mimeType: 'image/webp', bufferView: 0}], bufferViews: [{}]},
    associations: new Map([[texture, {textures: 0}]]),
    getDependency: async () => bytes.buffer,
  };
}
function texture(id, colorSpace = SRGBColorSpace) {
  const texture = new Texture(new RoadImage(id));
  texture.colorSpace = colorSpace;
  texture.needsUpdate = true;
  return texture;
}

function recordingDevice() {
  const created = [], deleted = [], uploaded = [], mipmaps = [], info = {memory: {textures: 0}};
  const gl = {TEXTURE_2D: 3553, TEXTURE0: 33984, RGBA: 6408, UNSIGNED_BYTE: 5121,
    createTexture(){ const handle = {}; created.push(handle); return handle; },
    deleteTexture(handle){ deleted.push(handle); }, texParameteri(){}, pixelStorei(){},
    generateMipmap(target){ mipmaps.push(target); }};
  const properties = WebGLProperties();
  const state = {activeTexture(){}, bindTexture(){}, texStorage2D(){}, texSubImage2D(...args){ uploaded.push(args.at(-1)); }};
  const device = new WebGLTextures(gl, {has:()=>false,get:()=>null}, state, properties,
    {maxTextureSize:4096,maxTextures:16,getMaxAnisotropy:()=>1}, {convert:v=>v}, info);
  return {created, deleted, uploaded, mipmaps, bind(t){device.setTexture2D(t,0);return properties.get(t).__webglTexture;}};
}

test('matching immutable embedded road maps share source, one native allocation per context and last-owner disposal', async t => {
  const original = globalThis.HTMLImageElement; globalThis.HTMLImageElement = RoadImage;
  t.after(() => { if(original)globalThis.HTMLImageElement=original;else delete globalThis.HTMLImageElement; });
  const a = texture('narrow'), b = texture('wide');
  const originalSources = [a.source, b.source]; assert.notEqual(...originalSources);
  b.offset.x = .6;
  await Promise.all([shareRoadTextureSources(parser(a)), shareRoadTextureSources(parser(b))]);
  assert.notEqual(a,b); assert.equal(a.source,b.source); assert.equal(b.offset.x,.6); assert.equal(a.offset.x,0);
  const first = recordingDevice(), restored = recordingDevice();
  assert.equal(first.bind(a), first.bind(b)); assert.equal(first.created.length,1);
  assert.equal(first.uploaded.length,1); assert.equal(first.mipmaps.length,1);
  assert.equal(restored.bind(a),restored.bind(b)); assert.equal(restored.created.length,1);
  assert.notEqual(first.created[0],restored.created[0]);
  a.dispose();assert.equal(first.deleted.length,0);assert.equal(restored.deleted.length,0);
  assert.equal(first.bind(b), first.created[0]);
  b.dispose();assert.deepEqual(first.deleted,first.created);assert.deepEqual(restored.deleted,restored.created);
});

test('different embedded bytes or sampler/color space, animated sources and other routes stay independent', async t => {
  const original = globalThis.HTMLImageElement; globalThis.HTMLImageElement = RoadImage;
  t.after(() => { if(original)globalThis.HTMLImageElement=original;else delete globalThis.HTMLImageElement; });
  const ref = texture('ref'); await shareRoadTextureSources(parser(ref,129));
  for(const [name,tag,options,configure] of [
    ['different bytes',130,{},()=>{}], ['linear data',129,{},t=>t.colorSpace=NoColorSpace],
    ['different wrapping',129,{},t=>t.wrapS=1000], ['animated',129,{chunk:'ANIM'},()=>{}],
    ['different road name',129,{name:'unrecognized'},()=>{}],
    ['unrelated asset',129,{path:'/models/vehicles/'},()=>{}], ['external image',129,{},t=>t.image.src='https://example.com/image.webp'],
  ]) {
    const other=texture(name);configure(other);const before=other.source;await shareRoadTextureSources(parser(other,tag,options));
    assert.notEqual(other.source,ref.source,name);assert.equal(other.source,before,name);
  }
  const unhashable=texture('failure'), broken=parser(unhashable,129);broken.getDependency=async()=>{throw Error('unavailable');};
  const before=unhashable.source;await shareRoadTextureSources(broken);assert.equal(unhashable.source,before);
});

test('a changed source or decoded image URL cannot become the source of a new immutable road map', async t => {
  const original = globalThis.HTMLImageElement; globalThis.HTMLImageElement = RoadImage;
  t.after(() => { if(original)globalThis.HTMLImageElement=original;else delete globalThis.HTMLImageElement; });
  for(const [tag,mutate] of [[239,t=>{t.image.src='blob:changed';}],[240,t=>{t.image=new RoadImage('replacement');}]]){
    const first=texture('first'),next=texture('next');
    await shareRoadTextureSources(parser(first,tag));mutate(first);
    const incoming=next.source;await shareRoadTextureSources(parser(next,tag));
    assert.equal(next.source,incoming);assert.notEqual(next.source,first.source);
  }
  const waiting=texture('incoming'), changed=parser(waiting,155);
  const pool=prepareRoadTextureSources(changed);
  await pool.start(0,Promise.resolve(waiting));
  waiting.image.src='blob:changed-before-ready';
  pool.apply();
  const clean=texture('clean');await shareRoadTextureSources(parser(clean,155));
  assert.notEqual(clean.source,waiting.source);
});

test('scene readiness skips a late digest permanently and starts only requested images once', async t => {
  const original = globalThis.HTMLImageElement; globalThis.HTMLImageElement = RoadImage;
  t.after(() => { if(original)globalThis.HTMLImageElement=original;else delete globalThis.HTMLImageElement; });
  const reference=texture('ready'), late=texture('late');
  await shareRoadTextureSources(parser(reference,223));
  const input=parser(late,223), read=input.getDependency;
  input.json.images.push({...input.json.images[0],name:'asphalt_01_R',bufferView:1});
  input.json.bufferViews.push({});
  let release;
  const stalled=new Promise(resolve=>{release=resolve;});
  const reads=[];
  input.getDependency=async(type,index)=>{reads.push([type,index]);await stalled;return read();};
  const pool=prepareRoadTextureSources(input), originalSource=late.source;
  const decoding=Promise.resolve(late);
  const sha=pool.start(0,decoding);
  pool.start(0,decoding);
  await decoding;
  assert.equal(pool.apply(),undefined);
  assert.equal(late.source,originalSource);
  assert.deepEqual(reads,[['bufferView',0]]);
  release();
  await sha;
  pool.apply();
  assert.equal(late.source,originalSource);
  assert.notEqual(late.source,reference.source);
  pool.start(1,decoding);
  assert.deepEqual(reads,[['bufferView',0]]);
});

test('the loader returns its original decode promise and synchronously finishes while SHA is stalled', async t=>{
  const original=globalThis.HTMLImageElement;globalThis.HTMLImageElement=RoadImage;
  t.after(()=>{if(original)globalThis.HTMLImageElement=original;else delete globalThis.HTMLImageElement;});
  const sample=texture('nativePromise'), input=parser(sample,197), decode=Promise.resolve(sample);
  input.textureLoader={};
  let loads=0, reads=0, finish;
  const stalled=new Promise(resolve=>{finish=resolve;});
  input.loadImageSource=(index,loader)=>{
    assert.equal(index,0);assert.equal(loader,input.textureLoader);loads++;
    return decode;
  };
  const read=input.getDependency;
  input.getDependency=async()=>{reads++;await stalled;return read();};
  const plugin=embeddedTextureImages(input);
  assert.equal(plugin.beforeRoot(),null);
  assert.equal(input.loadImageSource(0,input.textureLoader),decode);
  assert.equal(loads,1);assert.equal(reads,1);
  const source=sample.source;
  assert.equal(plugin.afterRoot(),null);
  finish();
  assert.equal(await decode,sample);assert.equal(sample.source,source);
});

test('vest sharing requires the rebuilt corset route and an exact pinned PNG', async t => {
  const original = globalThis.HTMLImageElement; globalThis.HTMLImageElement = RoadImage;
  t.after(() => { if (original) globalThis.HTMLImageElement = original; else delete globalThis.HTMLImageElement; });
  const input = parser(texture('candidate'), 19, {name:'normal',path:'/models/characters/female/wardrobe/corsets/'});
  assert.equal(prepareUnderbustTextureSources(input),undefined);
  input.json.nodes = [{name:'UNDERBUST_SOURCE_REFIT'}];
  input.json.textures = [{source:0}];
  input.json.images[0].mimeType = 'image/png';
  const a = texture('changed1'), b = texture('changed2');
  for (const current of [a,b]) {
    input.associations = new Map([[current,{textures:0}]]);
    const pool = prepareUnderbustTextureSources(input);
    await pool.start(0,Promise.resolve(current));
    pool.apply();
  }
  assert.notEqual(a.source,b.source,'a new export with matching names cannot enter the pool');
  input.options.path = '/models/characters/wardrobe/';
  assert.equal(prepareUnderbustTextureSources(input),undefined);
});

test('rebuilt vest cuts share only the two large image sources and retain separate owners', async t => {
  const {readFile} = await import('node:fs/promises');
  const path = '/models/characters/female/wardrobe/corsets/';
  const urls = ['gothic-underbust-vest.garage.glb','gothic-underbust-vest-tucked.mobile.glb'];
  let files;
  try {
    files = await Promise.all(urls.map(name => readFile(new URL('../public'+path+name,import.meta.url))));
  } catch (error) {
    if (error.code === 'ENOENT' && process.env.AVENLAB_WARDROBE_REQUIRE_ASSETS !== '1') return t.skip('Missing vest GLBs');
    throw error;
  }
  if (files.some(b => b.toString('ascii',0,4) !== 'glTF') && process.env.AVENLAB_WARDROBE_REQUIRE_ASSETS !== '1') {
    return t.skip('Vest assets are LFS pointers');
  }
  const original = globalThis.HTMLImageElement; globalThis.HTMLImageElement = RoadImage;
  t.after(() => { if (original) globalThis.HTMLImageElement = original; else delete globalThis.HTMLImageElement; });
  const device = recordingDevice();
  for (const [name,size] of [['normal',2048],['Facing-Cloth',3072]]) {
    const pair = [];
    for (const b of files) {
      const end = 20 + b.readUInt32LE(12), json = JSON.parse(b.toString('utf8',20,end));
      const index = json.images.findIndex(image => image.name === name);
      const current = texture(name+pair.length,name === 'normal' ? NoColorSpace : SRGBColorSpace);
      current.image.width = current.image.height = current.image.naturalWidth = current.image.naturalHeight = size;
      current.offset.x = pair.length / 2;
      const textures = json.textures.findIndex(def => def.source === index);
      const pool = prepareUnderbustTextureSources({
        json, options:{path:'/__staging-assets/release'+path}, associations:new Map([[current,{textures}]]),
        async getDependency(type,view) {
          assert.equal(type,'bufferView');
          const {byteOffset=0,byteLength} = json.bufferViews[view];
          const start = b.byteOffset + end + 8 + byteOffset;
          return b.buffer.slice(start,start + byteLength);
        },
      });
      await pool.start(index,Promise.resolve(current));
      pool.apply();
      pair.push(current);
    }
    const [a,b] = pair;
    assert.notEqual(a,b);
    assert.equal(a.source,b.source);
    assert.equal(a.offset.x,0);
    assert.equal(b.offset.x,.5);
    assert.equal(device.bind(a),device.bind(b));
    a.dispose();
    assert.equal(device.deleted.length,device.created.length-1);
    b.dispose();
    assert.deepEqual(device.deleted,device.created);
  }
  assert.equal(device.created.length,2);
  assert.equal(device.uploaded.length,2);
});

test('the image comparison baseline does not initiate vest hashing', async t => {
  const original = globalThis.HTMLImageElement; globalThis.HTMLImageElement = RoadImage;
  t.after(() => { if (original) globalThis.HTMLImageElement = original; else delete globalThis.HTMLImageElement; });
  for (const [plugin,expectedReads] of [[baselineTextureImages,0],[embeddedTextureImages,1]]) {
    const current = texture('vest');
    const input = parser(current, 17, {name:'Facing-Cloth',path:'/models/characters/female/wardrobe/corsets/'});
    input.json.nodes = [{name:'UNDERBUST_SOURCE_REFIT'}];
    input.json.textures = [{source:0}];
    input.json.images[0].mimeType = 'image/png';
    input.textureLoader = {};
    const decoding = Promise.resolve(current), read = input.getDependency;
    let reads = 0;
    input.loadImageSource = () => decoding;
    input.getDependency = async () => { reads++; return read(); };
    const loader = plugin(input);
    loader.beforeRoot();
    assert.equal(input.loadImageSource(0,input.textureLoader),decoding);
    assert.equal(reads,expectedReads);
    assert.equal(loader.afterRoot(),null);
  }
});
