import {purgePulse} from "../vehicles/nitrousPulse.ts";
import {createTurboResponse} from './turboResponse.ts';
import {engineCharacter} from "./audioProfiles.ts";
import {peekVehicleAudio,smoothAudioParam,type SharedVehicleAudio} from './sharedAudio.ts';
import {synthesizeVehicleLoop,SAMPLE_RATE,type ProceduralSample} from './proceduralSamples.ts';
import type {VehicleAudioSettings} from './audioSettings.ts';
import type {VehicleSoundState,AudioPoint} from './vehicleSoundModel.ts';
import type {ExternalEngineFeed} from './recordedEngineContinuity.ts';

export type AudioListenerPose={position:AudioPoint;forward:AudioPoint;up:AudioPoint};
type Voice={
  family:string; mixer:GainNode; panner:PannerNode; distance:BiquadFilterNode; wet:GainNode;
  engine?:{source:AudioBufferSourceNode;exhaust:BiquadFilterNode;intake:BiquadFilterNode;idle:GainNode;load:GainNode};
  external?:ExternalEngineFeed; texture:AudioBufferSourceNode; surface:BiquadFilterNode; surfaceGain:GainNode;
  turbine?:{tone:OscillatorNode; filter:BiquadFilterNode; gain:GainNode}; air:AudioBufferSourceNode; airGain:GainNode;
  nodes:AudioNode[]; sources:(AudioBufferSourceNode|OscillatorNode)[];
  purgingAt?:number; boosting?:boolean; pressedAt?:number; overrun:number; response:ReturnType<typeof createTurboResponse>; burst:number; previousLoad:number; previousGear:number; respawns:number;
};
type Graph={context:AudioContext;mix:GainNode;echo:DelayNode;echoFilter:BiquadFilterNode;feedback:GainNode;echoReturn:GainNode};
const normalized=(value:number)=>Number.isFinite(value)?Math.max(0,Math.min(1,value)):0;

/** Native Web Audio graph: no sample processing in JavaScript after allocation,
 * no download/decode on the driving path and at most six reusable vehicle voices.
 * Engine envelopes follow server telemetry; sounds never modify simulation. */
export function createVehicleAudioEngine(getRuntime:()=>SharedVehicleAudio|null=peekVehicleAudio){
  const voices=new Map<string,Voice>(),buffers=new Map<ProceduralSample,AudioBuffer>();
  let graph:Graph|null=null,bufferContext:AudioContext|null=null;

  const buffer=(context:AudioContext,kind:ProceduralSample)=>{
    if(bufferContext!==context){buffers.clear();bufferContext=context;}
    let value=buffers.get(kind);
    if(!value){
      const samples=synthesizeVehicleLoop(kind),created=context.createBuffer(1,samples.length,SAMPLE_RATE);
      created.copyToChannel(samples,0);buffers.set(kind,created);value=created;
    }
    return value;
  };
  const releaseVoice=(id:string)=>{
    const voice=voices.get(id);if(!voice)return;
    voice.external?.route(null);
    for(const source of voice.sources){try{source.stop();}catch{/* already ended */}}
    for(const node of voice.nodes)node.disconnect();
    voices.delete(id);
  };
  const releaseGraph=()=>{
    for(const id of voices.keys())releaseVoice(id);
    if(!graph)return;
    for(const node of [graph.mix,graph.echo,graph.echoFilter,graph.feedback,graph.echoReturn])node.disconnect();
    graph=null;
  };
  const init=(runtime:SharedVehicleAudio)=>{
    if(graph?.context===runtime.context)return graph;
    releaseGraph();
    const context=runtime.context,mix=context.createGain(),echo=context.createDelay(1),
      echoFilter=context.createBiquadFilter(),feedback=context.createGain(),echoReturn=context.createGain();
    mix.gain.value=0;mix.connect(runtime.output);
    echo.delayTime.value=.14;echoFilter.type='lowpass';echoFilter.frequency.value=2900;
    feedback.gain.value=.2;echoReturn.gain.value=.5;
    echo.connect(echoFilter);echoFilter.connect(feedback).connect(echo);
    echoFilter.connect(echoReturn).connect(mix);
    graph={context,mix,echo,echoFilter,feedback,echoReturn};return graph;
  };
  const makeVoice=(state:VehicleSoundState,g:Graph,external?:ExternalEngineFeed)=>{
    const c=g.context,nodes:AudioNode[]=[],sources:(AudioBufferSourceNode|OscillatorNode)[]=[];
    const gain=()=>{const n=c.createGain();n.gain.value=0;nodes.push(n);return n;};
    const filter=(type:BiquadFilterType)=>{const n=c.createBiquadFilter();n.type=type;nodes.push(n);return n;};
    const source=(kind:ProceduralSample)=>{
      const n=c.createBufferSource();n.buffer=buffer(c,kind);n.loop=true;nodes.push(n);sources.push(n);return n;
    };
    const mixer=gain(),panner=c.createPanner(),distance=filter('lowpass'),wet=gain();
    nodes.push(panner);mixer.gain.value=1;distance.frequency.value=15000;
    panner.panningModel='equalpower';panner.distanceModel='inverse';
    panner.refDistance=state.profile.referenceDistance;panner.maxDistance=250;panner.rolloffFactor=1.15;
    mixer.connect(distance).connect(panner);panner.connect(g.mix);panner.connect(wet).connect(g.echo);
    let engine:Voice['engine'];
    if(!external){
      const loop=source(state.profile.family),exhaust=filter('lowpass'),intake=filter('bandpass'),idle=gain(),load=gain();
      intake.frequency.value=1400;intake.Q.value=.7;exhaust.Q.value=.7;
      loop.connect(exhaust).connect(idle).connect(mixer);
      loop.connect(intake).connect(load).connect(mixer);
      engine={source:loop,exhaust,intake,idle,load};
    }
    const texture=source(state.profile.tracks?'track':state.profile.marine?'air':'friction'),
      surface=filter('bandpass'),surfaceGain=gain();
    texture.connect(surface).connect(surfaceGain).connect(mixer);
    // An external dyno feed owns all induction and valve sounds. Keep the air
    // source for nitrous, but never start a second blower or turbo over it.
    let turbine: Voice['turbine'];
    if(!external?.induction){
      const tone=c.createOscillator(),low=filter('lowpass'),volume=gain();
      nodes.push(tone);sources.push(tone);
      tone.type='sine';tone.frequency.value=800;low.frequency.value=3200;low.Q.value=.7;
      tone.connect(low).connect(volume).connect(mixer);
      turbine={tone,filter:low,gain:volume};
    }
    const air=source('air'),airFilter=filter('highpass'),airGain=gain();
    airFilter.frequency.value=1600;air.connect(airFilter).connect(airGain).connect(mixer);
    for(const s of sources)s.start();
    const voice:Voice={family:state.profile.family,mixer,panner,distance,wet,engine,external,
      texture,surface,surfaceGain,turbine,air,airGain,nodes,sources,overrun:0,response:createTurboResponse(),burst:0,
      previousLoad:state.load,previousGear:state.gear,respawns:state.respawns};
    voices.set(state.id,voice);return voice;
  };
  const positionPanner=(panner:PannerNode,position:AudioPoint,now:number)=>{
    if(panner.positionX){
      smoothAudioParam(panner.positionX,position[0],now,.035);
      smoothAudioParam(panner.positionY,position[1],now,.035);
      smoothAudioParam(panner.positionZ,position[2],now,.035);
    }else panner.setPosition(...position);
  };
  const positionListener=(listener:AudioListener,pose:AudioListenerPose,now:number)=>{
    if(listener.positionX){
      for(const [parameter,value] of [
        [listener.positionX,pose.position[0]],[listener.positionY,pose.position[1]],[listener.positionZ,pose.position[2]],
        [listener.forwardX,pose.forward[0]],[listener.forwardY,pose.forward[1]],[listener.forwardZ,pose.forward[2]],
        [listener.upX,pose.up[0]],[listener.upY,pose.up[1]],[listener.upZ,pose.up[2]],
      ] as [AudioParam,number][])smoothAudioParam(parameter,value,now,.035);
    }else{listener.setPosition(...pose.position);listener.setOrientation(...pose.forward,...pose.up);}
  };
  return {
    update(states:readonly VehicleSoundState[],listener:AudioListenerPose,settings:VehicleAudioSettings,delta=.05,enclosure=0,
      recorded?:{id:string;feed:ExternalEngineFeed}){
      const runtime=getRuntime();
      if(!runtime||runtime.context.state!=='running'||!settings.enabled||settings.master<=0){releaseGraph();return;}
      const selected=states.filter(s=>s.running||s.rolling>.01||s.slip>.01).slice(0,Math.min(6,settings.maxVoices));
      if(!selected.length){positionListener(runtime.context.listener,listener,runtime.context.currentTime);releaseGraph();return;}
      const continuing=!graph&&!!recorded;
      const g=init(runtime),now=g.context.currentTime,dt=Math.min(.2,Math.max(.01,delta));
      // The transferred engine is already audible. Do not restart a graph fade
      // from zero when it moves from the garage output to the live car mixer.
      if(continuing)g.mix.gain.value=1;
      const wanted=new Set(selected.map(s=>s.id));
      // Release old slots before allocating any replacement: the cap is hard.
      for(const id of voices.keys())if(!wanted.has(id))releaseVoice(id);
      positionListener(g.context.listener,listener,now);
      smoothAudioParam(g.mix.gain,1,now,.05);
      for(const state of selected){
        if(!wanted.has(state.id))continue;
        const external=recorded?.id===state.id?recorded.feed:undefined;
        const old=voices.get(state.id);
        if(old&&(old.family!==state.profile.family||old.external!==external))releaseVoice(state.id);
        const v=voices.get(state.id)??makeVoice(state,g,external);
        if(v.respawns!==state.respawns){v.pressedAt=undefined;v.response.reset();v.burst=0;v.overrun=0;v.previousLoad=state.load;v.previousGear=state.gear;v.respawns=state.respawns;}
        const distance=Math.hypot(state.position[0]-listener.position[0],state.position[1]-listener.position[1],state.position[2]-listener.position[2]);
        const location:AudioPoint=settings.spatial?state.position:[
          listener.position[0]+listener.forward[0]*distance,
          listener.position[1]+listener.forward[1]*distance,
          listener.position[2]+listener.forward[2]*distance,
        ];
        positionPanner(v.panner,location,now);
        smoothAudioParam(v.distance.frequency,state.cockpit ? 3200 : Math.max(850,15000/(1+distance*.035)),now,.12);
        const throttle=normalized(state.load),running=state.running?1:0;
        if(v.engine){
          const [brightness,bass]=engineCharacter(state.vehicleId);
          // Keep each procedural engine's timbre and RPM pitch. A brief
          // exhaust and intake attack also reaches the low harmonics at idle.
          if(!running||settings.engines<=0)v.pressedAt=undefined;
          else if(state.pedalRev)v.pressedAt=now;
          const elapsed=v.pressedAt===undefined ? Infinity : now-v.pressedAt;
          const accent=elapsed>=0&&elapsed<.65 ? .11*Math.exp(-elapsed/.12) : 0;
          const response=accent>.08 ? .015 : .06;
          const lift=state.running && !state.profile.marine && !state.profile.tracks
            ? normalized((v.previousLoad-throttle-.12)*1.5)*normalized((state.rpm-1400)/2600) : 0;
          v.overrun=running*Math.max(lift,v.overrun*Math.exp(-dt/.24))*(1-throttle);
          smoothAudioParam(v.engine.source.playbackRate,Math.max(.2,Math.min(8,state.rpm/state.profile.baseRpm)),now,.05);
          smoothAudioParam(v.engine.idle.gain,running*settings.engines*bass*(.1+throttle*.06+.45*accent+.06*v.overrun-.045*normalized((state.rpm-1050)/700)*(1-throttle)**2),now,response);
          smoothAudioParam(v.engine.load.gain,running*settings.engines*(throttle*.14+accent)*brightness,now,response);
          smoothAudioParam(v.engine.exhaust.frequency,(state.profile.marine?360:state.profile.tracks?650:900*brightness)+throttle*4200-320*v.overrun,now);
          smoothAudioParam(v.engine.intake.frequency,650+state.rpm*.32,now);
        }
        const surfaceLevel=state.profile.tracks?state.rolling*settings.tracks*.16:
          state.profile.marine?state.rolling*settings.tracks*.07:
          (state.rolling*.018+state.slip*.12)*settings.tires;
        smoothAudioParam(v.surfaceGain.gain,surfaceLevel,now);
        smoothAudioParam(v.texture.playbackRate,state.profile.tracks ? .35+state.speed/6 : 1,now,.1);
        smoothAudioParam(v.surface.frequency,state.profile.tracks?750+state.speed*25:450+state.slip*2000+state.speed*12,now);
        smoothAudioParam(v.surface.Q,state.profile.tracks?1.2:1+state.slip*5,now);
        if (state.boost && !v.boosting && !state.profile.tracks && !state.profile.marine) v.purgingAt=now;
        v.boosting=state.boost;
        const purge=state.running ? purgePulse(now,v.purgingAt ?? -1) : 0;
        let airLevel=settings.nitrous*((state.boost ? .085 : 0)+purge*.19);
        if(v.turbine){
          // Smaller twin turbos spool earlier. A belt-driven blower follows crank speed
          // directly, with no turbo lag or blow-off when the throttle closes.
          const kit=state.engineSetup?.kit??'factory',twin=kit==='twin',blower=kit==='blower';
          const turbo=kit==='factory'?state.profile.turbo:twin||kit==='single';
          const stage=normalized((state.engineSetup?.stages.turbo??0)/3);
          const level=settings.turbo*running*(1+.36*stage);
          if(!turbo||!running){v.response.reset();v.burst=0;}
          else {
            const vent=v.response.step(twin,state.rpm,throttle,v.previousGear!==state.gear,dt);
            v.burst=Math.max(vent*.8,v.burst*Math.exp(-dt/(twin ? .116 : .152)));
          }
          const spool=v.response.pressure;
          v.previousLoad=throttle;v.previousGear=state.gear;
          const belt=normalized(state.rpm/7500);
          const shape=blower?'triangle':'sine';
          if(v.turbine.tone.type!==shape)v.turbine.tone.type=shape;
          const frequency=blower?belt*2850:(twin?1050:800)+spool*(twin?3850:3600);
          const whine=blower?belt*(.006+.025*throttle):spool*.021;
          smoothAudioParam(v.turbine.tone.frequency,frequency,now,blower ? .04 : .14);
          smoothAudioParam(v.turbine.filter.frequency,blower?3700:2300+spool*(twin?1450:1000),now,.16);
          smoothAudioParam(v.turbine.gain.gain,level*whine,now,.08);
          airLevel+=v.burst*level*(twin ? .11 : .13);
        }
        smoothAudioParam(v.airGain.gain,airLevel*(state.cockpit ? .74 : 1),now,.025);
        smoothAudioParam(v.wet.gain,settings.echo*(.025+normalized(enclosure)*.6),now,.25);
        v.external?.route(v.mixer);
      }
    },
    // Menus, stale snapshots, world changes and hidden tabs all release loop
    // sources and delay tails. Nothing old resumes when the session returns.
    silence:releaseGraph,
    dispose(){releaseGraph();buffers.clear();bufferContext=null;},
    diagnostics(){return {voices:voices.size,buffers:buffers.size,graph:graph!==null};},
  };
}
