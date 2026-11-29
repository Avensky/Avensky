import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDialogueDirector } from './director.mjs';
const catalog=JSON.parse(readFileSync(new URL('./catalog.v1.json',import.meta.url),'utf8'));
function verify(create, catalog, assert) {
  let d, scene, t=0, i=0, cases=0;
  const self={id:"player",consents:true,traits:{socialite:5},specialties:{}};
  function setup(context="garage", allow=false) {
    d=create(catalog,allow?{authorize:()=>true}:{});
    t=0;i=0;scene={key:"test",context,speakerId:self.id};d.setScene(scene);
  }
  function event(id, fields, extra={}) {
    const tr=catalog.triggers.find(x=>x.id===id);
    return {id:"e"+(++i),sceneKey:scene.key,context:scene.context,source:tr.source,event:tr.event,triggerId:id,occurredAt:t,actors:{self},fields,...extra};
  }
  function check(actual, expected, message) {cases++;assert(actual,expected,message);}
  const idle={combatActive:false,speechChannelAvailable:true,idleEligible:true,alone:true};
  setup();let e=event("garage.enter",{transitionComplete:true});
  check(d.submit(e,t),"started","entry");
  check(d.getSnapshot().triggerId,"garage.enter","entry snapshot");
  check(d.submit(e,t),"duplicate","dedupe");
  check(d.submit(event("idle.solo",idle),t),"busy","idle must not interrupt");
  t=10000;d.tick(t);check(d.getSnapshot(),null,"expiry");
  check(d.submit(event("garage.enter",{transitionComplete:true}),t),"cooldown","cooldown");
  check(d.submit(event("garage.editor",{station:"world_editor",transitionComplete:false}),t),"predicate","uncommitted station");
  check(d.submit(event("garage.editor",{station:"world_editor",transitionComplete:true}),t),"started","editor committed");
  d.setScene({key:"other",context:"heroes",speakerId:self.id});check(d.getSnapshot(),null,"scene clears");
  check(d.submit(event("garage.enter",{transitionComplete:true}),t),"context","stale scene");
  setup("wardrobe");check(d.submit(event("wardrobe.item",{committed:false,changed:true,selectionSettled:true}),t),"predicate","hover");
  check(d.submit(event("wardrobe.item",{committed:true,changed:true}),t),"predicate","unsettled");
  check(d.submit(event("wardrobe.item",{committed:true,changed:true,selectionSettled:true},{occurredAt:-6000}),t),"stale","stale event");
  check(d.submit(event("wardrobe.item",{committed:true,changed:true,selectionSettled:true,garmentCategory:"corset"}),t),"started","equip");
  setup("match");check(d.submit(event("command.follow_me",{accepted:true,intent:"follow_me"}),t),"audience","network disabled by default");
  setup("match",true);check(d.submit(event("command.go_to_ping",{accepted:true,intent:"go_to_ping",activePingValid:true}),t),"ping","missing ping id");
  check(d.submit(event("command.go_to_ping",{accepted:true,intent:"go_to_ping",activePingValid:true},{pingId:"p"}),t),"started","valid ping reference");
  setup("match",true);check(d.submit(event("awareness.sound",{audibleToSpeaker:true,visualConfirmed:false}),t),"predicate","sound authorization");
  check(d.submit(event("awareness.sound",{audibleToSpeaker:true,visualConfirmed:false,observationShareAllowed:true}),t),"started","sound cue");
  check(d.submit(event("health.low",{isSelf:true,thresholdCrossed:true}),t),"started","critical preemption");
  check(d.getSnapshot().triggerId,"health.low","critical snapshot");
  setup("garage",true);const actors={self,A:{id:"a",consents:true,traits:{guardian:5}},B:{id:"b",consents:true,traits:{rebel:5}}};
  check(d.submit(event("idle.conversation",{...idle,eligibleParticipants:2},{actors,relationship:"friend"}),t),"started","conversation");
  const first=d.getSnapshot();t=first.expiresAt;d.tick(t);check(d.getSnapshot().speakerId,"b","next speaker");
  t=d.getSnapshot().expiresAt;d.tick(t);check(d.getSnapshot().speakerId,"a","third turn");
  t=d.getSnapshot().expiresAt;d.tick(t);check(d.getSnapshot(),null,"conversation ended");
  setup();check(d.submit(event("idle.solo",idle),t),"started","solo");
  check(d.submit(event("garage.enter",{transitionComplete:true}),t),"started","higher priority interrupt");
  check(d.getSnapshot().audio,null,"pending audio stays silent");
  return cases;
}
test('director contracts, interruption, authorization and conversation turns',()=>{ verify(createDialogueDirector,catalog,assert.equal); });
test('rank unlocks are fail closed, including malformed and missing attributes',()=>{
 const entry=catalog.entries.find(e=>e.id==='idle.rank.attributes.intellect.6');
 assert.ok(entry);
 const trigger=catalog.triggers.find(t=>t.id==='idle.solo');
 for(const [attributes,result] of [[undefined,'no_candidate'],[{intellect:5},'no_candidate'],[{intellect:6},'started'],[{intellect:10},'started'],[{intellect:11},'no_candidate'],[{intellect:6.5},'no_candidate'],[{intellect:'6'},'no_candidate']]){
  const director=createDialogueDirector({...catalog,entries:[entry]});
  director.setScene({key:'garage',context:'garage',speakerId:'self'});
  assert.equal(director.submit({id:'rank-test',sceneKey:'garage',context:'garage',triggerId:trigger.id,event:trigger.event,source:trigger.source,occurredAt:0,
   actors:{self:{id:'self',consents:true,attributes}},fields:{combatActive:false,speechChannelAvailable:true,idleEligible:true,alone:true}},0),result);
 }
 assert.ok(catalog.entries.filter(e=>e.eligibility.universal).every(e=>!e.eligibility.speakerRanks));
});

test('garage poke requires a deliberate burst and obeys local cooldown',()=>{
 const director=createDialogueDirector(catalog);
 const trigger=catalog.triggers.find(t=>t.id==='garage.poke');
 assert.equal(trigger.scope,'self');
 assert.equal(trigger.cooldownSeconds,30);
 const actor={id:'self',consents:true,traits:{joker:5}};
 director.setScene({key:'garage',context:'garage',speakerId:'self'});
 const event=(id,time,fields)=>({id,sceneKey:'garage',context:'garage',triggerId:trigger.id,event:trigger.event,source:trigger.source,occurredAt:time,actors:{self:actor},fields});
 assert.equal(director.submit(event('one',0,{deliberateTap:true,burstCount:1}),0),'predicate');
 assert.equal(director.submit(event('drag',1,{deliberateTap:false,burstCount:3}),1),'predicate');
 assert.equal(director.submit(event('poke',2,{deliberateTap:true,burstCount:3}),2),'started');
 assert.equal(director.getSnapshot().triggerId,'garage.poke');
 assert.equal(director.getSnapshot().audio,null);
 director.tick(10000);
 assert.equal(director.submit(event('again',10000,{deliberateTap:true,burstCount:3}),10000),'cooldown');
});
