import assert from 'node:assert/strict';
import {test} from 'node:test';
import {budget,emptyBuild,validateBuild,pointsLeft,adjustRank,eligibleRankLines} from './progression.mjs';
test('level milestones are deterministic, capped and separate',()=>{
 assert.equal(budget('attributes',9),12);assert.equal(budget('attributes',10),14);assert.equal(budget('attributes',20),16);
 assert.equal(budget('traits',10),17);assert.equal(budget('specialties',10),5);assert.equal(budget('attributes',100000),72);
 assert.equal(budget('attributes',NaN),12);
});
test('allocation enforces rank cap, budget, integer and known ids; refunds work',()=>{
 let b=emptyBuild();assert.ok(validateBuild(b));
 for(let i=0;i<9;i++) b=adjustRank(b,'attributes','intellect',1);
 assert.equal(b.attributes.intellect,10);assert.equal(adjustRank(b,'attributes','intellect',1),b);
 for(let i=0;i<3;i++) b=adjustRank(b,'attributes','luck',1);
 assert.equal(pointsLeft(b,'attributes'),0);assert.equal(adjustRank(b,'attributes','luck',1),b);
 assert.equal(pointsLeft(adjustRank(b,'attributes','luck',-1),'attributes'),1);
 assert.equal(validateBuild({...b,attributes:{...b.attributes,luck:10}}),null);
 assert.equal(validateBuild({...b,traits:{...b.traits,commander:2.5}}),null);
 assert.equal(validateBuild({...b,traits:{...b.traits,unknown:0}}),null);
 assert.equal(eligibleRankLines(b).filter(x=>x.id==='intellect').length,3);
});
