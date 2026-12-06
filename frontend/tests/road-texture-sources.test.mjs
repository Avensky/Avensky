import assert from 'node:assert/strict';
import test from 'node:test';
import { NoColorSpace, SRGBColorSpace, Texture } from 'three';
import { WebGLTextures } from 'three/src/renderers/webgl/WebGLTextures.js';
import { WebGLProperties } from 'three/src/renderers/webgl/WebGLProperties.js';
import { shareRoadTextureSources } from '../src/assets/roadTextureSources.ts';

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
  const waiting=texture('incoming'), changed=parser(waiting,155), read=changed.getDependency;
  changed.getDependency=async()=>{waiting.image.src='blob:changed-during-digest';return read();};
  await shareRoadTextureSources(changed);
  const clean=texture('clean');await shareRoadTextureSources(parser(clean,155));
  assert.notEqual(clean.source,waiting.source);
});
