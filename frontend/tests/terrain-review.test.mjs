import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readTerrainReview, terrainReviewMesh, terrainReviewBlockers } from "../src/worldBuilder/document/terrainReview.ts";

const map="binational_practice";
const header={format:"avensky-terrain-review",version:1,mapId:map,baseline:"1".repeat(40),
  sourceRevision:"2".repeat(64),sourcePayloadSHA256:"3".repeat(64),
  origin:[-117.163,32.716],originEN:[484724.6151178514,3619815.1366035114],
  crs:"EPSG:6340",verticalDatum:"NAVD88",horizontalScale:1,verticalScale:1,metresPerUnit:1,
  west:486500.25,north:3610600.75,spacing:.5,rows:201,columns:201,collarM:5,
  classification:"measured-height-provisional-land",gameZeroNavd88:null,releaseAllowed:false};
async function packed(override={}, raw) {
  const h=JSON.stringify({...header,...override});
  const samples=raw??Buffer.alloc(201*201*4);
  const b=Buffer.concat([Buffer.from(h),Buffer.of(0),samples]);
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",b)).toString("hex");
  return JSON.stringify({header:h,heights:samples.toString("base64"),sha256:hash});
}
test("bounded exact native-schema review is non-solid and nonpersistent",async()=>{
  const p=await packed();
  const result=await readTerrainReview(p,map), mesh=terrainReviewMesh(result);
  assert.equal(result.objects.length,25);assert.equal(mesh.indices.length,80000*3);
  assert.equal(mesh.positions.length,201*201*3);
  assert(result.objects.every(o=>o.locked&&!o.solid&&o.piece==="terrain-grid"));
  assert.equal(Math.min(...result.objects.map(o=>o.position[0]-o.size[0]/2)),-50);
  assert.equal(Math.max(...result.objects.map(o=>o.position[0]+o.size[0]/2)),50);
  assert.equal(terrainReviewBlockers({horizontalScale:.125,verticalScale:.28},result).length,3);
  assert.equal(terrainReviewBlockers({horizontalScale:1,verticalScale:1},result).length,2);
});
test("reject mismatched scale, world, datum, bounds, data length, digest and nonfinite samples",async()=>{
  for(const alt of [{horizontalScale:.125},{verticalScale:.28},{mapId:"another"}, {releaseAllowed:true},
    {gameZeroNavd88:0},{rows:200},{west:486000},{north:3610750},{origin:[0,0]}, {baseline:"bad"}])
    await assert.rejects(readTerrainReview(await packed(alt),map));
  await assert.rejects(readTerrainReview(await packed(), "wrong"));
  await assert.rejects(readTerrainReview(await packed({},Buffer.alloc(16)),map));
  const p=JSON.parse(await packed());p.sha256="0".repeat(64);
  await assert.rejects(readTerrainReview(JSON.stringify(p),map),/digest/);
  const bad=Buffer.alloc(201*201*4);bad.writeFloatLE(NaN);
  await assert.rejects(readTerrainReview(await packed({},bad),map));
});
test("optional private measured packet: shared grid vertices and sample elevations",async(t)=>{
  if(!process.env.AVENSKY_TERRAIN_REVIEW){t.skip("No private terrain packet supplied.");return}
  const result=await readTerrainReview(await readFile(process.env.AVENSKY_TERRAIN_REVIEW,"utf8"),map);
  const mapOfPoints=new Map();let repeated=0,max=0;
  for(const o of result.objects)for(const p of o.terrain.points){
    const xyz=p.map((v,i)=>o.position[i]+o.size[i]*v);
    const key=(xyz[0]+50)*2+":"+((xyz[2]+50)*2);
    const old=mapOfPoints.get(key);
    if(old!==undefined){max=Math.max(max,Math.abs(old-xyz[1]));repeated++}
    else mapOfPoints.set(key,xyz[1]);
  }
  assert.equal(mapOfPoints.size,201*201);
  assert.equal(repeated,25*41*41-201*201);
  assert(max<1e-9);
  assert(result.elevationRange[0]>0);
  console.log({measuredPoints:mapOfPoints.size,sharedDuplicates:repeated,maxSeamMetres:max,triangles:80000,elevationRange:result.elevationRange});
});
