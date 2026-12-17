import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isCharacterTap,createPokeTracker} from './poke.mjs';
test('deliberate taps only; no cancelled, dragged, long or off-actor presses',()=>{
 const valid={durationMs:100,maxTravelPx:2,endHit:true,cancelled:false};
 assert.equal(isCharacterTap(valid),true);
 for(const patch of [{durationMs:451},{maxTravelPx:9},{endHit:false},{cancelled:true},{durationMs:-1},{maxTravelPx:NaN}])
   assert.equal(isCharacterTap({...valid,...patch}),false);
});
test('three taps in a burst, global local cooldown, scene resets and stale clocks',()=>{
 let t=createPokeTracker();
 assert.equal(t.record('a',0),false);assert.equal(t.record('a',500),false);assert.equal(t.record('a',1000),true);
 assert.equal(t.record('a',1100),false);assert.equal(t.record('b',1200),false);
 assert.equal(t.record('b',31000),false);assert.equal(t.record('b',32000),false);assert.equal(t.record('b',32500),true);
 t=createPokeTracker();
 assert.equal(t.record('a',0),false);assert.equal(t.record('a',1000),false);assert.equal(t.record('b',1500),false);
 assert.equal(t.record('b',5000),false);assert.equal(t.record('b',4999),false);t.reset();assert.equal(t.record('b',5500),false);
});
