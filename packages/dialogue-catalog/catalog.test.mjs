import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const c=JSON.parse(readFileSync(new URL('./catalog.v1.json',import.meta.url),'utf8'));
const triggers=new Map(c.triggers.map(t=>[t.id,t]));
const classes=new Set(c.personality.classes.map(p=>p.id));
const specialties=new Set(c.personality.specialties.map(p=>p.id));
const matches=(p,fields)=>Object.hasOwn(fields,p.field)&&(p.op==='eq'?fields[p.field]===p.value:p.op==='gte'&&typeof fields[p.field]==='number'&&fields[p.field]>=p.value);
test('stable unique IDs and valid references',()=>{
 const ids=new Set();
 assert.equal(triggers.size,c.triggers.length);
 for(const e of c.entries){
  assert(!ids.has(e.id));ids.add(e.id);assert(triggers.has(e.triggerId));
  assert.equal(e.language,'en-US');assert.equal(e.provenance.thirdPartyText,false);
  if(e.eligibility.speakerSpecialty)assert(specialties.has(e.eligibility.speakerSpecialty.id));
  for(const l of e.lines){
   assert(!ids.has(l.id));ids.add(l.id);assert(l.text.trim());assert.equal(l.subtitle,l.text);
   assert(!l.personalityPreference||classes.has(l.personalityPreference));
   assert.deepEqual(l.audio,{status:'pending',assetId:null});
  }
  if(e.type==='conversation'){
   const turns=new Set(e.lines.map(l=>l.id.split('.').at(-1)));
   assert(turns.has(e.conversation.entryTurn));
   for(const edge of e.conversation.edges){assert(turns.has(edge.from));assert(turns.has(edge.to));}
   for(const end of e.conversation.terminalTurns)assert(turns.has(end));
  }
 }
});
test('universal commands retain neutral fallback and never create pings',()=>{
 assert.equal(new Set(c.commands.map(x=>x.intent)).size,c.commands.length);
 for(const cmd of c.commands){
  assert.equal(cmd.universal,true);assert.equal(cmd.createsPing,false);
  const t=triggers.get(cmd.triggerId);assert(t);assert.equal(t.source,'server_validated');
  assert.equal(t.createsPing,false);assert.equal(t.revealTargetLocation,false);
  assert(c.entries.some(e=>e.triggerId===t.id&&e.eligibility.universal&&e.lines.some(l=>!l.personalityPreference)));
 }
 assert.equal(triggers.get('command.go_to_ping').requiresPingId,true);
 assert(triggers.get('map.ping').predicates.some(p=>p.field==='createdByMinimap'&&p.value===true));
});
test('hover, unchanged and unsettled selections cannot qualify',()=>{
 for(const id of ['wardrobe.item','wardrobe.color','wardrobe.hair','vehicle.select','vehicle.paint']){
  const t=triggers.get(id);const fields={committed:true,changed:true,selectionSettled:true};
  assert(t.predicates.every(p=>matches(p,fields)));
  for(const field of Object.keys(fields))assert(!t.predicates.every(p=>matches(p,{...fields,[field]:false})));
  assert(!t.predicates.every(p=>matches(p,{})));
 }
});
test('unknown sounds require authorized audible observations without exact locations',()=>{
 const t=triggers.get('awareness.sound');
 assert.equal(t.revealTargetLocation,false);
 assert.equal(t.perception,'audible_only');
 assert(t.predicates.some(p=>p.field==='audibleToSpeaker'&&p.value===true));
 assert(t.predicates.some(p=>p.field==='observationShareAllowed'&&p.value===true));
 assert(!t.predicates.every(p=>matches(p,{audibleToSpeaker:true,visualConfirmed:false})));
 assert.equal(c.runtimePolicy.noProductionAudio,true);
});
test('all triggers have content, positive cooldowns and known predicates',()=>{
 for(const t of c.triggers){
  assert(c.entries.some(e=>e.triggerId===t.id));assert(t.cooldownSeconds>0);
  assert(t.priority>=0&&t.priority<=100);
  for(const p of t.predicates)assert(['eq','gte'].includes(p.op));
 }
 assert.equal(c.personality.budget,16);assert.equal(c.personality.maximumPerClass,5);
 assert.equal(c.personality.specialtyBudget,4);assert.equal(c.personality.maximumPerSpecialty,2);
});

test('every Japanese script has a matching English catalog caption', () => {
  const localized = JSON.parse(readFileSync(new URL('./garage-ja.v1.json', import.meta.url), 'utf8'));
  for (const [id, translation] of Object.entries(localized)) {
    assert.match(translation, /[ぁ-んァ-ン]/);
    assert.ok(c.entries.find(item => item.id === id)?.lines[0].subtitle, id);
  }
  assert.match(localized['idle.story.brother'], /お兄ちゃん/);
});

test('garage jokes stay in the right scene and have complete native scripts', () => {
  const es = JSON.parse(readFileSync(new URL('./garage-es.v1.json', import.meta.url), 'utf8'));
  const ja = JSON.parse(readFileSync(new URL('./garage-ja.v1.json', import.meta.url), 'utf8'));
  const jokes = c.entries.filter(entry => entry.tags.includes('garage_banter'));
  assert.equal(jokes.length, 6);
  for (const { id, triggerId, eligibility } of jokes) {
    assert.ok(es.lines[id] && ja[id], id);
    assert.equal(triggers.get(triggerId).scope, 'self');
    if (triggerId === 'idle.story') {
      assert.deepEqual(eligibility.predicates, [{ field: 'beat', op: 'eq', value: 'home' }]);
    }
  }
  assert.match(es.regions['es-ES']['vehicle.select.inspection'], /ITV/);
});

test('the wardrobe thought is spoken and the family tune is captioned', () => {
  const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
  const es = read('./garage-es.v1.json').lines;
  const ja = read('./garage-ja.v1.json');
  const jaVariants = read('./garage-ja-variants.v1.json');
  const english = id => c.entries.find(entry => entry.id === id).lines[0].subtitle;
  const wardrobe = 'wardrobe.item.002', humming = 'idle.story.hum';
  assert.equal(english(wardrobe), 'Maybe in a different color.');
  assert.equal(es[wardrobe], 'Tal vez en otro color.');
  assert.equal(ja[wardrobe], '別の色もいいかも。');
  assert.equal(jaVariants.yui[wardrobe], 'ちがう色もかわいいかも。');
  assert.equal(english(humming), '[Hums a tune]');
  assert.equal(es[humming], '[Tararea una melodía]');
  assert.equal(ja[humming], '［鼻歌を歌う］');
  assert.ok(Object.values(jaVariants).every(variant => !(humming in variant)));
});
