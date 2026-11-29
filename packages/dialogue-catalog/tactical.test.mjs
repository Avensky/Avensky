import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {WHEELS,commandsForWheel,activeLocalPing,mapTapValid,localPing,commandPreview} from './tactical.mjs';
const catalog=JSON.parse(readFileSync(new URL('./catalog.v1.json',import.meta.url),'utf8'));
test('all six wheels use eight universal commands; only existing pings are referenced',()=>{
 const p=localPing('s',{x:10,z:20},100,1);
 assert.ok(p);
 for(const w of WHEELS)assert.equal(commandsForWheel(catalog,w).length,8);
 for(const c of catalog.commands){
  const preview=commandPreview(catalog,c.intent,'s',p,100);
  assert.equal(preview?.intent,c.intent);assert.equal(preview.pingId,c.requiresActivePing?p.id:null);assert.equal(preview.localOnly,true);
 }
 assert.equal(commandPreview(catalog,'go_to_ping','s',null,100),null);
 assert.equal(commandPreview(catalog,'go_to_ping','other',p,100),null);
 assert.equal(commandPreview(catalog,'go_to_ping','s',p,30100),null);
 assert.equal(commandPreview(catalog,'unknown','s',p,100),null);
 assert.equal(activeLocalPing(p,'s',99),false);
 assert.equal(localPing('s',{x:NaN,z:0},100,1),null);
});
test('reject drags, long presses, cancels and off-map input',()=>{
 const tap={durationMs:100,travelPx:3,cancelled:false,inside:true};
 assert.equal(mapTapValid(tap),true);
 for(const patch of [{durationMs:501},{travelPx:9},{cancelled:true},{inside:false}])assert.equal(mapTapValid({...tap,...patch}),false);
});
