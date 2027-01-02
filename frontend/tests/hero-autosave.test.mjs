import test from 'node:test';
import assert from 'node:assert/strict';
import {HeroSaveQueue, takeConfirmedReset, watchConfirmedReset} from '../src/game/heroes/HeroSaveQueue.ts';
import {useHeroLoadouts,FACTORY_APPEARANCE} from '../src/vehicles/cosmetics/heroLoadouts.ts';
import {useSocialStore} from '../src/store/social/socialStore.ts';
const job=(vehicle,body,makeDefault=false)=>({hero:vehicle,vehicle,appearance:{...FACTORY_APPEARANCE,body},makeDefault});
test('the save queue strips copied BRZ accessories on unsupported chassis without changing paint',async()=>{
 const sent=[];const q=new HeroSaveQueue(async j=>{sent.push(j);},()=>{},()=>{},10000);
 try{
  const appearance={...FACTORY_APPEARANCE,trunkArt:'rally',trunkProp:'blue-bottle'};
  q.enqueue({hero:'mechanic',vehicle:'fortuner',appearance,makeDefault:false});
  q.enqueue({hero:'brz',vehicle:'brz',appearance,makeDefault:false});
  assert.ok(await q.flush());
  assert.equal(sent[0].appearance.trunkArt,'rally');
  assert.ok(!Object.hasOwn(sent[0].appearance,'trunkProp'));
  assert.equal(sent[1].appearance.trunkProp,'blue-bottle');
 }finally{q.dispose();}
});
test('rapid per-car edits coalesce; styles never select a main and newest main wins',async()=>{
 const sent=[];const q=new HeroSaveQueue(async j=>{sent.push(j);},()=>{},()=>{},10000);
 q.enqueue(job('brz','#ed258d'));q.enqueue(job('brz','#f4f5f7'));q.enqueue(job('camaro','#161a22'));assert(await q.flush());
 assert.deepEqual(sent.map(j=>[j.vehicle,j.appearance.body,j.makeDefault]),[['brz','#f4f5f7',false],['camaro','#161a22',false]]);
 sent.length=0;q.enqueue(job('brz','factory',true));q.enqueue(job('camaro','factory',true));q.enqueue(job('camaro','#ed258d'));assert(await q.flush());
 assert.deepEqual(sent.map(j=>[j.vehicle,j.makeDefault]),[['brz',false],['camaro',true]]);q.dispose();
});
test('a style change during an in-flight save follows it and never sends concurrently',async()=>{
 let unblock;let active=0,max=0;const sent=[];const gate=new Promise(r=>unblock=r);
 const q=new HeroSaveQueue(async j=>{active++;max=Math.max(max,active);sent.push(j.appearance.body);if(sent.length===1)await gate;active--;},()=>{},()=>{},10000);
 q.enqueue(job('brz','#ed258d'));const flush=q.flush();q.enqueue(job('brz','#f4f5f7'));unblock();assert(await flush);assert.equal(max,1);assert.deepEqual(sent,['#ed258d','#f4f5f7']);q.dispose();
});
test('failed autosaves retain the latest edit for explicit retry',async()=>{
 let fail=true;const states=[],saved=[];const q=new HeroSaveQueue(async()=>{if(fail)throw Error('Disconnected');},j=>saved.push(j),s=>states.push(s),10000);
 q.enqueue(job('brz','#f4f5f7'));assert.equal(await q.flush(),false);assert(states.includes('error'));fail=false;assert.equal(await q.flush(),true);assert.equal(saved[0].appearance.body,'#f4f5f7');q.dispose();
});
test('profile adoption clears foreign drafts and style acknowledgements preserve the main hero',()=>{
 const s=useHeroLoadouts.getState();s.adopt('alice','brz',{brz:{...FACTORY_APPEARANCE,body:'#f4f5f7'}});useHeroLoadouts.setState({draft:{vehicle:'brz',appearance:FACTORY_APPEARANCE}});
 s.save('camaro','camaro',{...FACTORY_APPEARANCE,body:'#ed258d'},false);assert.equal(useHeroLoadouts.getState().defaultHero,'brz');
 s.adopt('bob');assert.deepEqual(useHeroLoadouts.getState().loadouts,{});assert.equal(useHeroLoadouts.getState().draft,null);s.adopt(null);
});
test('a delayed profile view keeps the latest saved vehicle and still updates career data',()=>{
 const social=useSocialStore.getState();
 const view={profile:{id:'driver',name:'Driver',progression:{level:1,cosmetics_revision:0,character:null,character_presets:{},default_hero:'brz',hero_loadouts:{}}},
  players:[],teammates:[],requests:[],groups:[],worlds:[],world_invites:[],maps:[],current_world_id:null,limits:{max_active_worlds:3}};
 const painted=job('camaro','#ed258d').appearance;
 social.receive(view);
 social.acknowledgeProgression('driver',value=>value,{...view.profile.progression,cosmetics_revision:1,default_hero:'camaro',hero_loadouts:{camaro:painted}});
 social.receive({...view,profile:{...view.profile,progression:{...view.profile.progression,level:2}}});
 const current=useSocialStore.getState().view.profile.progression;
 assert.equal(current.default_hero,'camaro');
 assert.deepEqual(current.hero_loadouts.camaro,painted);
 assert.equal(current.level,2);
 social.receive({...view,profile:{...view.profile,id:'another-driver'}});
 assert.equal(useSocialStore.getState().view.profile.progression.default_hero,'brz');
 social.reset();
});
test('retrying an older failed main cannot overwrite a newer queued main choice',async()=>{
 let reject;const gate=new Promise((_,r)=>reject=r);let fail=true;const sent=[];
 const q=new HeroSaveQueue(async j=>{if(fail){await gate;}sent.push([j.hero,j.makeDefault]);},()=>{},()=>{},10000);
 q.enqueue(job('brz','factory',true));const first=q.flush();q.enqueue(job('camaro','factory',true));reject(Error('Offline'));assert.equal(await first,false);
 fail=false;assert(await q.flush());assert.deepEqual(sent,[['camaro',true],['brz',false]]);q.dispose();
});

test('each pending look survives earlier receipts and clears on its own final acknowledgement', async () => {
 const first = Promise.withResolvers(), second = Promise.withResolvers();
 const snapshots = [];
 const sent = [];
 const q = new HeroSaveQueue(j => {
  sent.push(j);
  return sent.length === 1 ? first.promise : second.promise;
 }, () => {}, (status, message, drafts) => snapshots.push({status, drafts}), 10000);
 try {
  q.enqueue(job('ae86','#f4f5f7'));
  const draining = q.flush();
  const mixed = job('ae86','#ed258d');
  mixed.appearance.ae86_parts = {wing:'pandem', hood:'mesa'};
  q.enqueue(mixed);
  q.enqueue(job('camaro','#161a22'));
  first.resolve();
  await Promise.resolve();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1].appearance.ae86_parts, mixed.appearance.ae86_parts);
  assert.deepEqual(q.pending('ae86'), mixed.appearance);
  assert.equal(q.pending('camaro').body, '#161a22');
  second.resolve();
  assert.ok(await draining);
  assert.deepEqual(Object.keys(snapshots.at(-2).drafts), ['camaro']);
  assert.deepEqual(snapshots.at(-1), {status:'saved',drafts:{}});
 } finally { q.dispose(); }
});

test('a style edit on a shared chassis keeps the explicitly selected hero even on retry', async () => {
 for (const inFlight of [false,true]) {
  const gate = Promise.withResolvers();
  const sent = [];
  const q = new HeroSaveQueue(j => {
   sent.push({...j});
   if (inFlight && sent.length === 1) return gate.promise;
   return Promise.resolve();
  }, () => {}, () => {}, 10000);
  try {
   q.enqueue({...job('fortuner','factory',true),hero:'mechanic'});
   const attempt = inFlight && q.flush();
   q.enqueue({...job('fortuner','#ed258d'),hero:'medic'});
   if (inFlight) {
    gate.reject(Error('Connection lost'));
    assert.equal(await attempt,false);
    assert.equal(q.pending('fortuner').body,'#ed258d');
   }
   assert.ok(await q.flush());
   assert.equal(sent.at(-1).hero,'mechanic');
   assert.equal(sent.at(-1).makeDefault,true);
   assert.equal(sent.at(-1).appearance.body,'#ed258d');
  } finally { q.dispose(); }
 }
});

test('a disposed account queue cannot acknowledge, report status or resurrect failed writes',async()=>{
 for(const fail of [true,false]){
  const gate=Promise.withResolvers(),states=[],saved=[];
  const q=new HeroSaveQueue(()=>gate.promise,j=>saved.push(j),s=>states.push(s),10000);
  q.enqueue(job('brz','#ed258d',true));
  const pending=q.flush();
  q.dispose();
  if(fail)gate.reject(Error('Disconnected'));else gate.resolve();
  assert.equal(await pending,false);
  assert.deepEqual(states,['pending','saving']);
  assert.equal(q.pending('brz'),undefined);
  assert.equal(await q.flush(),true);
  assert.deepEqual(saved,[]);
 }
});

test('a delayed copy selection isolates BRZ drafts, retries and main-car intent', async t => {
 const {setGarageCopyContext} = await import('../src/net/garageCopyContext.ts');
 const select = copy => setGarageCopyContext('driver','one',{brz:copy});
 for(const when of ['before send','during send','after rejection']){
  await t.test(when,async()=>{
   select(1);
   const gate=Promise.withResolvers(), sent=[], saved=[];
   let visible;
   const q=new HeroSaveQueue(async j=>{
    sent.push({...j});
    if(sent.length===1 && when!=='before send')await gate.promise;
   },j=>saved.push(j.copy),(status,message,drafts)=>{visible={status,message,drafts}},10000);
   try{
    q.enqueue({...job('brz','#be1732',true),copy:1});
    const first=when!=='before send' && q.flush();
    select(2);
    assert.equal(q.pending('brz'),undefined);
    assert.deepEqual(visible.drafts,{});
    assert.equal(visible.status,'idle');
    q.enqueue({...job('brz','#004466'),copy:2});
    if(when==='after rejection')gate.reject(Error('First car failed'));
    else gate.resolve();
    if(first)assert.equal(await first,false,'a stale save cannot advance the original navigation');
    assert.ok(await q.flush());
    assert.deepEqual(saved,[2]);
    assert.equal(sent.at(-1).copy,2);
    assert.equal(sent.at(-1).makeDefault,false);
    assert.equal(sent.at(-1).appearance.body,'#004466');
    assert.equal(visible.status,'saved');
    select(1);
    if(when==='during send'){
     assert.equal(q.pending('brz'),undefined);
    }else{
     assert.equal(visible.drafts.brz.body,'#be1732');
     assert.equal(visible.status,when==='before send'?'pending':'error');
     if(when==='after rejection')assert.equal(visible.message,'First car failed');
     assert.ok(await q.flush());
     assert.deepEqual(saved,[2,1]);
     assert.equal(sent.at(-1).copy,1);
     assert.equal(sent.at(-1).makeDefault,true);
     assert.equal(sent.at(-1).appearance.body,'#be1732');
    }
   }finally{q.dispose();setGarageCopyContext(null,null,{});}
  });
 }
});

test('a parked BRZ edit leaves other cars alone and cannot reclaim a newer main',async()=>{
 const {setGarageCopyContext}=await import('../src/net/garageCopyContext.ts');
 const select=brz=>setGarageCopyContext('driver','one',{brz});
 const sent=[],snapshots=[];
 const q=new HeroSaveQueue(async j=>{sent.push(j)},()=>{},(_,__,looks)=>snapshots.push(looks),10000);
 try{
  select(1);
  q.enqueue({...job('brz','#be1732',true),copy:1});
  q.enqueue({...job('supra','#445566'),copy:1});
  select(2);
  assert.deepEqual(Object.keys(snapshots.at(-1)),['supra']);
  q.enqueue({...job('supra','#123456',true),copy:1});
  assert.ok(await q.flush());
  assert.deepEqual(sent.map(j=>j.vehicle),['supra']);
  select(1);
  assert.ok(await q.flush());
  assert.deepEqual(sent.map(j=>[j.vehicle,j.makeDefault]),[['supra',true],['brz',false]]);
  q.enqueue({...job('brz','#aa1133'),copy:1});
  q.dispose();
  const count=snapshots.length;
  select(2);
  assert.equal(snapshots.length,count);
 }finally{q.dispose();setGarageCopyContext(null,null,{});}
});

test('whole-car reset waits for its own successful receipt on the selected copy',async()=>{
  const {setGarageCopyContext} = await import('../src/net/garageCopyContext.ts');
  const select = copy=>setGarageCopyContext('driver','one',{brz:copy});
  const first = Promise.withResolvers(), seen=[];
  let count=0;
  const q=new HeroSaveQueue(async j=>{
    seen.push(j.appearance.body);
    if(seen.length===1)await first.promise;
    if(seen.length===2)throw Error('offline');
  },j=>j.afterReset?.(),()=>{},10000);
  try {
    select(1);
    q.enqueue({...job('brz','#be1732'),copy:1});
    const pending=q.flush();
    q.enqueue({...job('brz','factory'),copy:1,afterReset:()=>count++});
    q.enqueue({...job('brz','factory',true),copy:1});
    assert.equal(count,0);
    first.resolve();
    assert.equal(await pending,false);
    assert.equal(count,0);
    select(2);
    await q.flush();
    assert.equal(count,0);
    select(1);
    assert.equal(await q.flush(),true);
    assert.equal(count,1);
    assert.deepEqual(seen,['#be1732','factory','factory']);
  } finally { q.dispose();setGarageCopyContext(null,null,{}); }
});

test('a successful late reset finishes once on return without a second save or a stale profile ack',async()=>{
 const {setGarageCopyContext,garageCopyNumber}=await import('../src/net/garageCopyContext.ts');
 const select=(copy,slot='one')=>setGarageCopyContext('driver',slot,{brz:copy});
 const gate=Promise.withResolvers(),finished=[],sent=[],acked=[];
 const q=new HeroSaveQueue(async j=>{sent.push(j.copy);await gate.promise;},j=>acked.push(j.copy),()=>{},10000);
 try {
  select(1);
  q.enqueue({...job('brz','factory'),copy:1,afterReset:()=>finished.push(garageCopyNumber('brz'))});
  const pending=q.flush();
  select(2);
  gate.resolve();
  assert.equal(await pending,false);
  assert.equal(takeConfirmedReset('brz'),undefined);
  assert.deepEqual(finished,[]);
  assert.deepEqual(acked,[]);
  select(1,'other');
  assert.deepEqual(finished,[]);
  select(1);
  assert.deepEqual(finished,[1]);
  assert.equal(takeConfirmedReset('brz'),undefined);
  select(2);select(1);
  assert.ok(await q.flush());
  assert.deepEqual(finished,[1]);
  assert.deepEqual(sent,[1]);
 } finally { q.dispose();setGarageCopyContext(null,null,{}); }
});

test('closing the workshop during a reset keeps only a successful receipt for the original car',async t=>{
 const {setGarageCopyContext}=await import('../src/net/garageCopyContext.ts');
 const select=(copy=1,owner='driver',slot='one')=>setGarageCopyContext(owner,slot,{brz:copy});
 for(const timing of ['closed','already reopened','other copy','other career','other account','rejected']){
  await t.test(timing,async()=>{
   const gate=Promise.withResolvers(), events=[];
   const q=new HeroSaveQueue(()=>gate.promise,()=>events.push('stale ack'),s=>events.push(s),10000);
   const finish=()=>events.push('reset');
   let unsubscribe;
   try {
    select();
    q.enqueue({...job('brz','factory'),copy:1,afterReset:()=>events.push('stale callback')});
    const pending=q.flush();
    q.dispose();
    if(timing==='other copy')select(2);
    if(timing==='other career')select(1,'driver','two');
    if(timing==='other account')select(1,'other');
    if(timing!=='closed')unsubscribe=watchConfirmedReset('brz',finish);
    assert.deepEqual(events,['pending','saving']);
    if(timing==='rejected')gate.reject(Error('denied'));
    else gate.resolve();
    assert.equal(await pending,false);
    assert.deepEqual(events,timing==='already reopened'?['pending','saving','reset']:['pending','saving']);
    if(timing!=='closed')assert.equal(takeConfirmedReset('brz'),undefined);
    assert.equal(takeConfirmedReset('supra'),undefined);
    unsubscribe?.();
    select();
    unsubscribe=watchConfirmedReset('brz',finish);
    assert.deepEqual(events,timing==='rejected'?['pending','saving']:['pending','saving','reset']);
    assert.equal(takeConfirmedReset('brz'),undefined);
    assert.equal(q.pending('brz'),undefined);
   } finally {unsubscribe?.();q.dispose();setGarageCopyContext(null,null,{});}
  });
 }
});

test('retry retains reset intent when a main-car choice follows a failed in-flight write',async()=>{
 const gate=Promise.withResolvers(), sent=[];
 let count=0;
 const q=new HeroSaveQueue(j=>{sent.push(j);return sent.length===1?gate.promise:Promise.resolve();},j=>j.afterReset?.(),()=>{},10000);
 try {
  q.enqueue({...job('brz','factory'),copy:1,afterReset:()=>count++});
  const first=q.flush();
  q.enqueue({...job('brz','factory',true),copy:1});
  gate.reject(Error('offline'));
  assert.equal(await first,false);
  assert.equal(count,0);
  assert.ok(await q.flush());
  assert.equal(count,1);
  assert.equal(sent.length,2);
  assert.equal(sent[1].makeDefault,true);
 } finally {q.dispose();}
});
