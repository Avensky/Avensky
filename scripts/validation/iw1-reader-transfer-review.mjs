// Independent source-identity review of the IW1 west/east reader transfer.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

export const implementationRevision='a31874417e801475fd973e9dc5fa34c3bad13b5c';
export const fixturePath='frontend/tests/fixtures/regional-contract.json';
export const testSourcePath='avenlab-server/src/world_sessions/regional/tests.rs';
const fixtureSha='06ca7c438c85f0a4fa3164a64e623209b63d7ca20483cd8a51cf3d5c40db4a83';
const testSourceSha='97c6c720bb0c5533a9421196cfc1511720139ece6620568f0fe80dc7319b18b5';
const digest=value=>createHash('sha256').update(value).digest('hex');
const sorted=values=>[...values].sort((a,b)=>a-b);

export function analyzeReaderTransfer(file) {
  const layout=file.authored_layout;
  const manifest=file.regional_manifest;
  assert.ok(layout && manifest?.world_id==='avensky-u4-pilot');
  const byId=new Map(layout.objects.map((object,index)=>[object.id,{object,index}]));
  assert.equal(byId.size,layout.objects.length,'fixture object IDs must be unique');
  const sector=id=>{
    const value=manifest.sectors.find(candidate=>candidate.id===id);
    assert.ok(value,`missing ${id} sector`);
    return value;
  };
  const solidIndices=value=>sorted([...value.object_ids,...value.dependencies]
    .map(id=>{
      const source=byId.get(id);
      assert.ok(source,`unknown source object ${id}`);
      return source.object.solid ? source.index : null;
    }).filter(index=>index!==null));
  const west=solidIndices(sector('u4-west'));
  const east=solidIndices(sector('u4-east'));
  const eastSet=new Set(east),westSet=new Set(west);
  const shared=west.filter(index=>eastSet.has(index));
  const westOnly=west.filter(index=>!eastSet.has(index));
  const eastOnly=east.filter(index=>!westSet.has(index));
  const initialUnion=sorted(new Set([...west,...east]));
  const sharedIds=shared.map(index=>layout.objects[index].id);
  const protectedIndices=sorted(manifest.protected_object_ids.map(id=>{
    const source=byId.get(id); assert.ok(source,`unknown protected object ${id}`);
    return source.index;
  }));
  const bridgeIndex=byId.get('u4-bridge-deck')?.index;
  const countBridgeReaders=readers=>readers.filter(reader=>reader.has(bridgeIndex)).length;
  const result={implementationRevision,worldId:manifest.world_id,
    sourceHash:manifest.source_hash,fixtureSha,testSourceSha,
    readers:{west,east,shared,westOnly,eastOnly},
    transitions:{initialUnion,westAfterEastExpiry:west,
      eastReturnAdds:eastOnly,westLeaveRemoves:westOnly,eastAfterWestLeave:east},
    sharedIds,protectedIndices,
    referenceCounts:{initialSharedReaders:countBridgeReaders([westSet,eastSet]),
      afterSingleReader:countBridgeReaders([eastSet])}};
  const failures=[];
  if (JSON.stringify(west)!==JSON.stringify([0,1,6,7])) failures.push(`west reader ${JSON.stringify(west)}`);
  if (JSON.stringify(east)!==JSON.stringify([3,4,6])) failures.push(`east reader ${JSON.stringify(east)}`);
  if (JSON.stringify(shared)!==JSON.stringify([6])) failures.push(`shared sources ${JSON.stringify(shared)}`);
  if (JSON.stringify(westOnly)!==JSON.stringify([0,1,7])) failures.push(`west-only sources ${JSON.stringify(westOnly)}`);
  if (JSON.stringify(eastOnly)!==JSON.stringify([3,4])) failures.push(`east-only sources ${JSON.stringify(eastOnly)}`);
  if (JSON.stringify(sharedIds)!==JSON.stringify(['u4-bridge-deck'])) failures.push(`shared IDs ${JSON.stringify(sharedIds)}`);
  if (JSON.stringify(protectedIndices)!==JSON.stringify([7])) failures.push(`protected sources ${JSON.stringify(protectedIndices)}`);
  const receiptSha256=digest(JSON.stringify(result));
  return {...result,receiptSha256,failures};
}

export function readPinnedTransfer() {
  const read=path=>execFileSync('git',['show',`${implementationRevision}:${path}`],
    {maxBuffer:64*1024*1024});
  const fixture=read(fixturePath),testSource=read(testSourcePath);
  assert.equal(digest(fixture),fixtureSha,'pinned regional fixture changed');
  assert.equal(digest(testSource),testSourceSha,'pinned native fixture source changed');
  const source=testSource.toString('utf8');
  assert.match(source,/target_only_after_return, vec!\[0, 1, 7\]/);
  assert.match(source,/fresh_indices, vec!\[3, 4, 6\]/);
  assert.match(source,/Some\(reloaded_east\), Some\(bridge_support\)/);
  return analyzeReaderTransfer(JSON.parse(fixture));
}

if (import.meta.main) {
  assert.ok(process.argv.length===2 ||
    (process.argv.length===3 && process.argv[2]==='--require-match'),
  'usage: iw1-reader-transfer-review.mjs [--require-match]');
  const result=readPinnedTransfer();
  console.log(JSON.stringify(result,null,2));
  if (process.argv[2]==='--require-match' && result.failures.length) {
    console.error(result.failures.join('; ')); process.exitCode=1;
  }
}
