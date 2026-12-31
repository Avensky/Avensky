import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {analyzeReaderTransfer,implementationRevision,readPinnedTransfer} from './iw1-reader-transfer-review.mjs';

const fixture=()=>JSON.parse(execFileSync('git',['show',
  `${implementationRevision}:frontend/tests/fixtures/regional-contract.json`],
{maxBuffer:64*1024*1024}));

test('pinned IW1 readers retain only the bridge across west to east ownership transfer',()=>{
  const result=readPinnedTransfer();
  assert.deepEqual(result.readers,{
    west:[0,1,6,7],east:[3,4,6],shared:[6],westOnly:[0,1,7],eastOnly:[3,4],
  });
  assert.deepEqual(result.transitions,{
    initialUnion:[0,1,3,4,6,7],westAfterEastExpiry:[0,1,6,7],
    eastReturnAdds:[3,4],westLeaveRemoves:[0,1,7],eastAfterWestLeave:[3,4,6],
  });
  assert.deepEqual(result.sharedIds,['u4-bridge-deck']);
  assert.deepEqual(result.protectedIndices,[7]);
  assert.deepEqual(result.referenceCounts,{initialSharedReaders:2,afterSingleReader:1});
  assert.deepEqual(result.failures,[]);
  assert.equal(result.receiptSha256,'617cc7edc36d56f7ab93f0cb28220b7f0f0f2d1697643505e86c19ad0035cb17');
});

test('claim fails if the protected west plot is treated as an east dependency',()=>{
  const changed=fixture();
  changed.regional_manifest.sectors.find(sector=>sector.id==='u4-east')
    .dependencies.push('u4-protected-plot');
  const result=analyzeReaderTransfer(changed);
  assert.deepEqual(result.readers.shared,[6,7]);
  assert.deepEqual(result.readers.westOnly,[0,1]);
  assert.ok(result.failures.some(failure=>failure.startsWith('shared sources')));
  assert.ok(result.failures.some(failure=>failure.startsWith('west-only sources')));
});

test('claim fails if the shared bridge is omitted from the east reader',()=>{
  const changed=fixture();
  changed.regional_manifest.sectors.find(sector=>sector.id==='u4-east').dependencies=[];
  const result=analyzeReaderTransfer(changed);
  assert.deepEqual(result.readers.shared,[]);
  assert.deepEqual(result.readers.east,[3,4]);
  assert.deepEqual(result.referenceCounts,{initialSharedReaders:1,afterSingleReader:0});
  assert.ok(result.failures.some(failure=>failure.startsWith('shared sources')));
});
