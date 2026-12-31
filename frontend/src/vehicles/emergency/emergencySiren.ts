import type { EmergencyFrame } from './emergencySignals.ts';
import type { RecordedSirenBank, SirenTone as Tone } from './recordedSiren.ts';
const designs = {wail:{period:4,center:760,swing:220},yelp:{period:.5,center:900,swing:240}} as const;
export function sirenPeriod(mode:Tone){return designs[mode].period;}
export function sirenFrequency(mode:Tone,t:number){
  const {period,center,swing}=designs[mode];
  return center-swing*Math.cos(2*Math.PI*t/period);
}
// An original procedural warning sound, not a recording. Integrated FM phase
// closes exactly at the loop boundary (integer cycles per period).
export function sirenSamples(mode:Tone,sampleRate:number):Float32Array<ArrayBuffer> {
  if(!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>192000)throw new RangeError('sample rate');
  const {period,center,swing}=designs[mode],omega=2*Math.PI/period;
  const samples=new Float32Array(Math.round(period*sampleRate));
  for(let i=0;i<samples.length;i++){
    const t=i/sampleRate, phase=2*Math.PI*(center*t-swing*Math.sin(omega*t)/omega);
    samples[i]=.66*Math.sin(phase)+.17*Math.sin(2*phase)+.06*Math.sin(3*phase);
  }
  return samples;
}
type Voice={source:AudioBufferSourceNode;gain:GainNode;mode:Tone;epoch: number};
const cache=new WeakMap<BaseAudioContext,Map<Tone,AudioBuffer>>();
function bufferFor(context:BaseAudioContext,mode:Tone){
  let buffers=cache.get(context);if(!buffers){buffers=new Map();cache.set(context,buffers);}
  let buffer=buffers.get(mode);if(!buffer){
    const samples=sirenSamples(mode,context.sampleRate);
    buffer=context.createBuffer(1,samples.length,context.sampleRate);buffer.copyToChannel(samples,0);buffers.set(mode,buffer);
  }
  return buffer;
}
/** Pass the already unlocked shared vehicle audio context and master output.
 * Position is in listener-normalized Three/world metres. No audio context
 * creation, autoplay, global volume override or ownership of the host graph. */
export function mountEmergencySiren(context:AudioContext,output:AudioNode,recorded?:RecordedSirenBank){
  const panner=context.createPanner();
  panner.panningModel='HRTF';panner.distanceModel='inverse';
  panner.refDistance=5;panner.maxDistance=110;panner.rolloffFactor=1.25;
  panner.connect(output);
  let active:Voice|null=null, retiring:Voice|null=null, disposed=false;
  const remove=(v:Voice)=>{v.source.onended=null;try{v.source.stop();}catch{/* already stopped */}v.source.disconnect();v.gain.disconnect();};
  const stop=(immediate=false)=>{
    if(!active){if(immediate&&retiring){remove(retiring);retiring=null;}return;}
    if(retiring){remove(retiring);retiring=null;}
    const voice=active;active=null;
    if(immediate){remove(voice);return;}
    const now=context.currentTime;
    if(typeof voice.gain.gain.cancelAndHoldAtTime==='function')voice.gain.gain.cancelAndHoldAtTime(now);
    else {const value=voice.gain.gain.value;voice.gain.gain.cancelScheduledValues(now);voice.gain.gain.setValueAtTime(value,now);}
    voice.gain.gain.linearRampToValueAtTime(0,now+.04);
    retiring=voice;
    voice.source.onended=()=>{voice.source.disconnect();voice.gain.disconnect();if(retiring===voice)retiring=null;};
    voice.source.stop(now+.045);
  };
  return {
    update(frame:EmergencyFrame,clockMs:number,position:readonly [number,number,number],audible:boolean){
      if(disposed)return;
      if(!audible||context.state!=='running'||!frame.siren||!Number.isFinite(clockMs)||!Number.isFinite(frame.elapsedSeconds)||frame.elapsedSeconds<0||!position.every(Number.isFinite)){stop(!audible||context.state!=='running');return;}
      const now=context.currentTime;
      panner.positionX.setValueAtTime(position[0],now);panner.positionY.setValueAtTime(position[1],now);panner.positionZ.setValueAtTime(position[2],now);
      const epoch=clockMs-frame.elapsedSeconds*1000;
      const mode=frame.siren;
      const buffer=(recorded?.context===context?recorded.get(mode):null)??bufferFor(context,mode);
      if(active&&active.mode===mode&&active.source.buffer===buffer&&Math.abs(active.epoch-epoch)<20)return;
      stop();
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=buffer;source.loop=true;source.connect(gain).connect(panner);
      gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(.24,now+.045);
      source.start(now,frame.elapsedSeconds%(buffer.length/buffer.sampleRate));
      active={source,gain,mode,epoch};
    },
    dispose(){if(disposed)return;disposed=true;stop(true);panner.disconnect();}
  };
}
