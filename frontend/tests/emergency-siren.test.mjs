import test from 'node:test';
import assert from 'node:assert/strict';
import {emergencyFrame,emergencyLens} from '../src/vehicles/emergency/emergencySignals.ts';
import {mountEmergencySiren,sirenFrequency,sirenPeriod,sirenSamples} from '../src/vehicles/emergency/emergencySiren.ts';
const state=(mode,now=1000,changedAtMs=1000)=>({mode,changedAtMs,receivedAtMs:now});
test('synchronized alternation and dead intervals, independent of sound',()=>{
 for(const mode of ['lights','wail','yelp'])for(const [t,n,p] of [[0,1,0],[329,1,0],[330,0,0],[400,0,1],[729,0,1],[730,0,0],[800,1,0]]){
  const f=emergencyFrame(state(mode,1000+t),1000+t);
  assert.equal(emergencyLens(f,'negative-x'),n);assert.equal(emergencyLens(f,'positive-x'),p);
  assert.equal(f.center,Math.max(n,p)*.65);assert.equal(f.siren,mode==='lights'?null:mode);
 }
});
test('late joining clients use same phase, motion reduction only affects visual output',()=>{
 const t=10766, a=emergencyFrame(state('wail',t-200),t),b=emergencyFrame(state('wail',t-20),t);
 assert.deepEqual(a,b);
 const steady=emergencyFrame(state('wail',t),t,true);assert.equal(steady.negative,.55);assert.equal(steady.positive,.55);assert.equal(steady.siren,'wail');
});
test('invalid, absent, future, stale, off snapshots fail dark and silent',()=>{
 for(const s of [null,state('off'),state('invalid'),state('wail',1001),state('wail',1000,1001),state('wail',-501,-600),state('wail',NaN),state('wail',1000,NaN)]){
  const f=emergencyFrame(s,1000);assert.equal(f.mode,'off');assert.equal(f.siren,null);assert.equal(f.negative+f.positive+f.center,0);
 }
});
for(const mode of ['wail','yelp'])test(mode+' original audio is periodic, bounded and spectrally distinct',()=>{
 const rate=48000,a=sirenSamples(mode,rate),period=sirenPeriod(mode);
 assert.equal(a.length,rate*period);assert.equal(a[0],0);assert.equal(sirenFrequency(mode,0),sirenFrequency(mode,period));
 let max=0,power=0,jump=0;for(let i=0;i<a.length;i++){max=Math.max(max,Math.abs(a[i]));power+=a[i]**2;jump=Math.max(jump,Math.abs(a[i]-a[(i+1)%a.length]));}
 assert.ok(max<.9&&max>.5);assert.ok(power/a.length>.2);assert.ok(Math.abs(a.at(-1)-a[0])<=jump);
 assert.ok(sirenFrequency(mode,period/2)>sirenFrequency(mode,0)+400);
 assert.equal(sirenFrequency(mode,0),mode==='wail'?540:660);
});
function fakeGraph(){
 const sources=[],gains=[],panners=[];
 const param=()=>({value:0,events:[],setValueAtTime(value,time){this.value=value;this.events.push(['set',value,time]);},linearRampToValueAtTime(value,time){this.events.push(['ramp',value,time]);},cancelAndHoldAtTime(time){this.events.push(['hold',time]);}});
 const node=()=>({links:[],disconnected:false,connect(out){this.links.push(out);return out;},disconnect(){this.disconnected=true;}});
 const ctx={sampleRate:48000,state:'running',currentTime:10,
 createPanner(){const p={...node(),positionX:param(),positionY:param(),positionZ:param()};panners.push(p);return p;},
 createGain(){const g={...node(),gain:param()};gains.push(g);return g;},
 createBuffer(n,len,sr){return {length:len,sampleRate:sr,copyToChannel(a){this.samples=a;}};},
 createBufferSource(){const s={...node(),starts:[],stops:[],start(...x){this.starts.push(x);},stop(...x){this.stops.push(x);}};sources.push(s);return s;}};
 return {ctx,sources,gains,panners,output:node()};
}
test('audio graph is spatial, phase-aligned, stable across snapshots, independent per vehicle',()=>{
 const {ctx,sources,panners,output}=fakeGraph();const a=mountEmergencySiren(ctx,output),b=mountEmergencySiren(ctx,output);
 a.update(emergencyFrame(state('wail',1500),1500),1500,[2,0,4],true);
 a.update(emergencyFrame(state('wail',1510),1510),1510,[3,0,4],true);
 b.update(emergencyFrame(state('wail',1500),1500),1500,[8,0,1],true);
 assert.equal(sources.length,2);assert.deepEqual(sources[0].starts,[[10,.5]]);
 assert.equal(panners[0].positionX.value,3);assert.equal(panners[1].positionX.value,8);
 assert.equal(sources[0].buffer,sources[1].buffer);a.dispose();assert.equal(sources[0].disconnected,true);assert.equal(sources[1].disconnected,false);b.dispose();
});
test('light-only, mute, hide/suspend, mode change, off and dispose release audio safely',()=>{
 const {ctx,sources,panners,output}=fakeGraph(),a=mountEmergencySiren(ctx,output);
 function update(mode,now=1000,audible=true){a.update(emergencyFrame(state(mode,now),now),now,[0,0,0],audible);}
 update('lights');assert.equal(sources.length,0);
 update('wail');update('yelp',1500);assert.equal(sources.length,2);assert.deepEqual(sources[0].stops[0],[10.045]);
 update('off',1510);update('off',1520);assert.equal(sources[0].disconnected,true);assert.equal(sources[1].disconnected,false);
 sources[1].onended();assert.equal(sources[1].disconnected,true);
 update('wail',1600);update('wail',1610,false);assert.equal(sources[2].disconnected,true);
 ctx.state='suspended';update('wail',1620);assert.equal(sources.length,3);ctx.state='running';update('wail',1630);
 a.dispose();a.dispose();assert.equal(sources[3].disconnected,true);assert.equal(panners[0].disconnected,true);update('wail',1640);assert.equal(sources.length,4);
});

import {createRecordedSirenBank,decodeRecordedLoop,SILVERADO_RECORDED_LOOPS} from '../src/vehicles/emergency/recordedSiren.ts';
import {stagingRecordedSirenBank} from '../src/vehicles/emergency/recordedSirenAssets.ts';
import {readFile} from 'node:fs/promises';
async function fixture(samples=120000){
 const bytes=new ArrayBuffer(44+samples*2),v=new DataView(bytes);
 for(const [i,n] of [[0,0x52494646],[8,0x57415645],[12,0x666d7420],[36,0x64617461]])v.setUint32(i,n);
 for(const [i,n] of [[4,bytes.byteLength-8],[16,16],[24,48000],[28,96000],[40,samples*2]])v.setUint32(i,n,true);
 for(const [i,n] of [[20,1],[22,1],[32,2],[34,16],[44,16384]])v.setUint16(i,n,true);
 const sha256=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
 return {bytes,spec:{path:'/models/test.bin',bytes:bytes.byteLength,samples,sha256}};
}
test('recorded bank verifies PCM and hash, deduplicates preparation and isolates bad clips',async()=>{
 const {ctx}=fakeGraph(), {bytes,spec}=await fixture();
 let calls=0;
 const bank=createRecordedSirenBank(ctx,async s=>{calls++;return s.path===spec.path?bytes:bytes.slice(0,-1);},{wail:spec,yelp:{...spec,path:'/other.bin'}});
 assert.equal(bank.get('wail'),null);assert.equal(bank.prepare(),bank.prepare());await bank.prepare();
 assert.equal(calls,2);assert.equal(bank.get('wail').samples[0],.5);assert.equal(bank.get('yelp'),null);
 const bad=bytes.slice(0);new Uint8Array(bad)[44]^=1;
 await assert.rejects(decodeRecordedLoop(ctx,bad,spec),/digest/);
 const badHeader=bytes.slice(0);new DataView(badHeader).setUint16(22,2,true);
 await assert.rejects(decodeRecordedLoop(ctx,badHeader,{...spec,sha256:Buffer.from(await crypto.subtle.digest('SHA-256',badHeader)).toString('hex')}),/header/);
});
test('late recorded upgrade uses its actual period and bounded crossfade; no new voice when off',async()=>{
 const {ctx,sources,output}=fakeGraph(), {bytes,spec}=await fixture();
 const bank=createRecordedSirenBank(ctx,async()=>bytes,{wail:spec,yelp:spec});
 const a=mountEmergencySiren(ctx,output,bank), now=8250;
 const update=(mode,t)=>a.update(emergencyFrame(state(mode,t,1000),t),t,[0,0,0],true);
 update('wail',now);assert.equal(sources[0].buffer.length,192000);
 await bank.prepare();update('wail',now);assert.equal(sources.length,2);
 assert.equal(sources[1].buffer,bank.get('wail'));assert.deepEqual(sources[1].starts,[[10,2.25]]);
 assert.deepEqual(sources[0].stops[0],[10.045]);update('wail',now+10);assert.equal(sources.length,2);
 update('lights',now+20);assert.equal(sources[0].disconnected,true);a.dispose();assert.equal(sources[1].disconnected,true);
});
test('missing release makes no network request and shares bank only within its audio context',async()=>{
 const {ctx}=fakeGraph(), other=fakeGraph().ctx;
 const bank=stagingRecordedSirenBank(ctx);assert.equal(bank,stagingRecordedSirenBank(ctx));assert.notEqual(bank,stagingRecordedSirenBank(other));
 await bank.prepare();assert.equal(bank.get('wail'),null);assert.equal(bank.get('yelp'),null);
});
test('private recorded loop readback matches exact production pins and decodes', {skip:!process.env.AVENSKY_PRIVATE_SIREN_DIR},async()=>{
 const {ctx}=fakeGraph();
 for(const mode of ['wail','yelp']){
  const file=await readFile(process.env.AVENSKY_PRIVATE_SIREN_DIR+'/'+mode+'.wav');
  const spec=SILVERADO_RECORDED_LOOPS[mode], buffer=await decodeRecordedLoop(ctx,Uint8Array.from(file).buffer,spec);
  assert.equal(buffer.length,spec.samples);assert.equal(buffer.sampleRate,48000);
  let peak=0;for(const v of buffer.samples)peak=Math.max(peak,Math.abs(v));
  assert.ok(peak>.1&&peak<1);
 }
});
test('verified private manifest matches runtime pins and is registered in the release',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../scripts/staging-silverado-emergency-audio.json',import.meta.url),'utf8'));
 const active=JSON.parse(await readFile(new URL('../scripts/staging-private-asset-catalogs.json',import.meta.url),'utf8'));
 assert.deepEqual(manifest,Object.fromEntries(Object.values(SILVERADO_RECORDED_LOOPS).map(s=>[s.path,{sha256:s.sha256,size:s.bytes}])));
 assert.equal(active.filter(p=>p==='frontend/scripts/staging-silverado-emergency-audio.json').length,1);
});

import {createWorldEmergencyAudio} from '../src/vehicles/emergency/worldEmergencyAudio.ts';
import {AMBULANCE_ID} from '../src/vehicles/emergency/emergencyLenses.ts';
test('shared world siren owner caps nearby voices and releases on stale data or context replacement',()=>{
 const first=fakeGraph(),second=fakeGraph(),world=createWorldEmergencyAudio();
 const runtime={context:first.ctx,output:first.output};
 const entities=[['near',2,'wail'],['mid',8,'yelp'],['far',120,'wail'],['lights',1,'lights'],['third',10,'wail']]
 .map(([id,x,mode])=>({id,position:[x,0,0],vehicle_id:AMBULANCE_ID,emergency:{mode,changed_at_tick:60}}));
 const snapshot={tick:90,tick_dt_s:1/60,received_at_ms:1000,entities};
 const run=(r,s,t)=>world.update(r,s,t,[0,0,0],[0,0,1],true,2);
 run(runtime,snapshot,1000);
 assert.equal(first.panners.length,2);assert.equal(first.sources.length,2);
 run(runtime,snapshot,1050);assert.equal(first.sources.length,2);
 run(runtime,snapshot,2600);assert.ok(first.panners.every(p=>p.disconnected));
 run(runtime,{...snapshot,received_at_ms:2600},2600);assert.equal(first.panners.length,4);
 run({context:second.ctx,output:second.output},{...snapshot,received_at_ms:2600},2600);
 assert.ok(first.panners.every(p=>p.disconnected));assert.equal(second.sources.length,2);
 world.silence();assert.ok(second.panners.every(p=>p.disconnected));
});


test('a nearby silent ambulance preloads the exact recorded bank without starting a voice',async()=>{
 const {ctx,sources,panners,output}=fakeGraph(), {bytes,spec}=await fixture();
 let loads=0;
 const bank=createRecordedSirenBank(ctx,async()=>{loads++;return bytes;},{wail:spec,yelp:spec});
 const world=createWorldEmergencyAudio(()=>bank);
 const runtime={context:ctx,output};
 const entity={id:'ems',vehicle_id:AMBULANCE_ID,position:[2,0,0]};
 const tick=90, received_at_ms=1000;
 const run=(entities,now=1000)=>world.update(runtime,{tick,tick_dt_s:1/60,received_at_ms,entities},now,[0,0,0],[0,0,1],true,2);
 run([{...entity,position:[120,0,0]}]);
 run([{...entity,health:{defeated:true}}]);
 run([{...entity,vehicle_id:'brz'}]);
 run([entity],2600);
 assert.equal(loads,0);
 run([entity]);run([entity]);
 assert.equal(loads,2);assert.equal(sources.length,0);assert.equal(panners.length,0);
 await bank.prepare();
 run([{...entity,emergency:{mode:'wail',changed_at_tick:90}}]);
 assert.equal(sources.length,1);assert.equal(sources[0].buffer,bank.get('wail'));
 assert.equal(loads,2);world.silence();
});
