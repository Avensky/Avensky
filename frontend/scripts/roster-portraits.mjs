import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { rosterPortraitPath, VEHICLE_PORTRAIT } from '../src/game/preview/vehiclePortraitFrame.ts';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const heroes = new Map([['mechanic','fortuner'], ['logistics','landcruiser']]);
const views = JSON.parse(readFileSync(new URL('./roster-views.json',import.meta.url),'utf8'));

const reviewRows = JSON.parse(readFileSync(new URL('./pending-fleet.json',import.meta.url),'utf8'));

export function portraitJobs(release, catalog) {
  if (!catalog.vehicles?.length || catalog.release !== release.id) throw Error('Catalog release mismatch');
  const rows = new Map(catalog.vehicles.map(row => [row.id,row]));
  if (rows.size !== catalog.vehicles.length) throw Error('Duplicate selection');
  // Saved review links can outlive a player-facing tile (WRX Spec C).
  // Include each released review model once, skipping retired model URLs.
  for (const {id,url,sha256} of reviewRows) {
    if (!rows.has(id) && release.assets[url]) rows.set(id,{id,url,sha256,access:'review'});
  }
  return [...rows.values()].map(({id, access, url, sha256}) => {
    if (!/^[a-z0-9-]+$/.test(id) || !sha256 || sha256 !== release.assets[url]?.sha256)
      throw Error('Missing or stale model for ' + id);
    // These selections use an upgraded visual in the garage while retaining the save ID.
    const trophy = id === 'review-tacoma-baja';
    const source = trophy ? '/models/staging-detail/tacoma-baja-27.glb' :
      id === 'review-model-3-standard-source' ? rows.get('review-model-3-realistic-graphics')?.url : url;
    if (!release.assets[source]) throw Error('Missing fitted visual for ' + id);
    const model = access === 'garage' ? (heroes.get(id) ?? id) : null;
    return { pin:release.assets[source], options:{id, model, trophy, exposure:views[id]?.exposure} };
  });
}

export function verifyModel(bytes, pin) {
  if (bytes.length !== pin.size || digest(bytes) !== pin.sha256) throw Error('Private model digest mismatch');
}

export async function encodePortrait(id, png, output) {
  const image = sharp(png);
  const {width,height,hasAlpha} = await image.metadata();
  if (width !== VEHICLE_PORTRAIT.width || height !== VEHICLE_PORTRAIT.height || !hasAlpha)
    throw Error('Invalid portrait frame for ' + id);
  const alpha = await image.clone().extractChannel('alpha').raw().toBuffer();
  let left = width, right = -1, top = height, bottom = -1;
  for (let pixel = 0; pixel < alpha.length; pixel++) {
    if (alpha[pixel] < 48) continue;
    const x = pixel % width, y = Math.floor(pixel / width);
    left = Math.min(left,x);
    right = Math.max(right,x);
    top = Math.min(top,y);
    bottom = Math.max(bottom,y);
  }
  if (left < 1 || top < 1 || right >= width-1 || bottom >= height-1 ||
      Math.max((right-left)/width, (bottom-top)/height) < .40) throw Error('Empty, clipped or tiny render for ' + id);
  const webp = await image.webp({quality:87, alphaQuality:92, effort:5, smartSubsample:true}).toBuffer();
  writeFileSync(join(output,id+'.webp'), webp, {mode:0o600,flag:'wx'});
  return {url:rosterPortraitPath(id), sha256:digest(webp), size:webp.length};
}

export async function reviewSheet(ids, output) {
  const layers = [];
  for (const [i,id] of ids.entries()) {
    const left = i%5*276, top = Math.floor(i/5)*184;
    const input = await sharp(join(output,id+'.webp')).resize(268,157).png().toBuffer();
    layers.push({input,left,top});
    const caption = '<svg width="274" height="24"><text x="137" y="15" font-size="11" text-anchor="middle" fill="#d0e4ef">'+id+'</text></svg>';
    layers.push({input:Buffer.from(caption),left,top:top+157});
  }
  await sharp({create:{width:1380,height:Math.ceil(ids.length/5)*184,channels:3,background:'#243141'}})
    .composite(layers).jpeg({quality:91}).toFile(join(output,'review.jpg'));
}
