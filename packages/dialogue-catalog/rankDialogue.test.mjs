import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {emptyBuild} from './progression.mjs';
import {rankDialogueEntries,rankDialoguePreview,rankRequirementsMet} from './rankDialogue.mjs';
const catalog=JSON.parse(readFileSync(new URL('./catalog.v1.json',import.meta.url),'utf8'));
const entries=rankDialogueEntries(catalog);
test('preview reads the actual catalog and shares director eligibility',()=>{
 assert.equal(entries.length,50);
 const blank=emptyBuild();
 assert.equal(rankDialoguePreview(entries,blank,'attributes','intellect').totalAvailable,0);
 for(const item of entries){
  const build={...blank,[item.pool]:{...blank[item.pool],[item.id]:item.minimum}};
  const below={...build,[item.pool]:{...build[item.pool],[item.id]:item.minimum-1}};
  assert.equal(rankRequirementsMet([item.requirement],{self:build}),true);
  assert.equal(rankRequirementsMet([item.requirement],{self:below}),false);
  assert.equal(rankDialoguePreview(entries,build,item.pool,item.id).current?.lineId,item.lineId);
  assert.equal(rankDialoguePreview(entries,below,item.pool,item.id).next?.lineId,item.lineId);
 }
});
test('malformed and unknown actor ranks fail closed',()=>{
 const requirement={speaker:'self',pool:'attributes',id:'intellect',minimum:6};
 for(const intellect of [undefined,null,6.5,'6',11,-1]){
  assert.equal(rankRequirementsMet([requirement],{self:{attributes:{intellect}}}),false);
 }
 assert.equal(rankRequirementsMet([{...requirement,id:'unknown'}],{self:{attributes:{unknown:10}}}),false);
 assert.equal(rankRequirementsMet([],{}),false);
});
