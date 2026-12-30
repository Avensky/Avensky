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
