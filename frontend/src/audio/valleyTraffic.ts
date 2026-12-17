import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import { excavationRun } from "../worldBuilder/generation/excavationProfile.ts";
import { smoothAudioParam, type SharedVehicleAudio } from "./sharedAudio.ts";

type Position={x:number;y:number;z:number};
export type TrafficStreet={origin:Position;dx:number;dz:number};
type Voice={gain:number;pan:number;filter:number};
const silent:Voice={gain:0,pan:0,filter:750};

export function trafficStreet(objects:LayoutObject[]):TrafficStreet|undefined {
  const a=objects.find(o=>o.id==="sd-valley-pier-north"), b=objects.find(o=>o.id==="sd-valley-pier-south");
  if(!a || !b)return;
  const x=(a.position[0]+b.position[0])/2,z=(a.position[2]+b.position[2])/2;
  for(const o of objects){
    if(!o.id.startsWith("sd-valley-parkway-road-"))continue;
    const deck=excavationRun(o);
    if(!deck)continue;
    const dx=deck.b[0]-deck.a[0],dz=deck.b[2]-deck.a[2],length=Math.hypot(dx,dz);
    if(length<1)continue;
    const t=((x-deck.a[0])*dx+(z-deck.a[2])*dz)/(length*length);
    const lateral=Math.abs((x-deck.a[0])*dz-(z-deck.a[2])*dx)/length;
    if(t < -.01 || t > 1.01 || lateral > 1.2)continue;
    return {origin:{x,y:deck.a[1]+t*(deck.b[1]-deck.a[1])+.55,z},dx:dx/length,dz:dz/length};
  }
}

/** Two independent rolling pass-bys below the freeway, panned in camera space.
 * Higher ears hear a more distant, filtered bed. Sunset lowers its level. */
export function trafficVoice(street:TrafficStreet,eye:Position,right:{x:number;z:number},time:number,
  voice:0|1,sunset:number,ambience:number,spatial:boolean):Voice {
  const dx=eye.x-street.origin.x,dy=eye.y-street.origin.y,dz=eye.z-street.origin.z;
  if(ambience<=0 || Math.hypot(dx,dz)>83 || Math.abs(dy)>23)return silent;
  const period=voice?20:16, travel=voice?12:11;
  const phase=((time+(voice?8:1))%period+period)%period;
  if(phase>=travel)return silent;
  const t=phase/travel, dir=voice?-1:1, along=dir*(t-.5)*124;
  const rx=street.dx*along-street.dz*dir*4.8-dx, rz=street.dz*along+street.dx*dir*4.8-dz;
  const distance=Math.hypot(rx,rz,dy*2);
  const edge=Math.max(0,1-distance/57);
  const envelope=Math.min(1,6*t,6*(1-t));
  const gain=.105*ambience*envelope*edge*edge/(1+.038*distance)*(1-.47*sunset);
  const pan=spatial?.88*Math.max(-1,Math.min(1,(right.x*rx+right.z*rz)/Math.max(9,Math.hypot(rx,rz)))):0;
  return {gain,pan,filter:680+1170*edge-200*sunset};
}

function tireBuffer(context:AudioContext) {
  const rate=12000, n=rate*3, buffer=context.createBuffer(1,n,rate),samples=buffer.getChannelData(0);
  let seed=8171,low=0,mid=0;
  for(let i=0;i<n;i++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const white=seed/2147483648-1;
    low+=(white-low)*.041;mid+=(white-mid)*.34;
    const phase=2*Math.PI*i/rate;
    samples[i]=.64*low+.32*(mid-low)+.023*Math.sin(73*phase)+.014*Math.sin(146*phase);
  }
  // Blend the seam so a slow-moving listener never hears a buffer restart.
  const fade=rate/40;
  for(let i=0;i<fade;i++)samples[n-fade+i]+= (samples[i]-samples[n-fade+i])*i/fade;
  return {buffer,loopStart:fade/rate};
}
export function startTrafficAudio(runtime:SharedVehicleAudio) {
  const {context,output}=runtime,{buffer,loopStart}=tireBuffer(context);
  const tracks=[0,1].map(i=>{
    const source=context.createBufferSource(),tone=context.createBiquadFilter(),gain=context.createGain();
    const pan=typeof context.createStereoPanner==="function"?context.createStereoPanner():undefined;
    source.buffer=buffer;source.loop=true;source.loopStart=loopStart;source.playbackRate.value=i?.86:1;
    tone.type="lowpass";tone.Q.value=.56;gain.gain.value=0;
    source.connect(tone).connect(gain);
    if(pan)gain.connect(pan).connect(output);else gain.connect(output);
    source.onended=()=>{source.disconnect();tone.disconnect();gain.disconnect();pan?.disconnect();};
    source.start(0,i*.81);
    return {source,tone,gain,pan};
  });
  let closed=false;
  return {
    update(voices:Voice[]) {
      if(closed)return;
      tracks.forEach((track,i)=>{
        const info=voices[i],t=context.currentTime;
        smoothAudioParam(track.gain.gain,info.gain,t,.13);
        smoothAudioParam(track.tone.frequency,info.filter,t,.17);
        if(track.pan)smoothAudioParam(track.pan.pan,info.pan,t,.16);
      });
    },
    dispose() {
      if(closed)return;
      closed=true;
      for(const track of tracks) {
        const t=context.currentTime;
        if(context.state==="running")smoothAudioParam(track.gain.gain,0,t,.045);
        track.source.stop(t+(context.state==="running"?.23:0));
      }
    }
  };
}
