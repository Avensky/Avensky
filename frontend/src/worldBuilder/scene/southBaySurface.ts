import { createContext } from 'react';
import { Float32BufferAttribute, type BufferGeometry, type MeshStandardMaterial } from 'three';
import type { LayoutObject } from '../document/layoutDocument.ts';
import type { GroundDetail } from '../../world/regionalTerrainMaterial.ts';
import { regionalSection } from '../roads/regionalSections.ts';
import { southBayPaintSection, southBayTerminal } from '../roads/southBayStreet.ts';
import { cycleDeck, deckStations } from './southBayStation.ts';

type Compile=MeshStandardMaterial['onBeforeCompile'];
export const BayDetailContext=createContext<GroundDetail|null>(null);

export function bayFinish(item:LayoutObject) {
  if(cycleDeck(item))return 'cycle';
  if(item.terrain?.traffic==='two-way' && item.terrain.columns===2){
    const profile=regionalSection(item.id);
    if(profile?.laneWidth===3.65 && profile.median===1.6)return 'divided';
  }
  const section=southBayPaintSection(item);
  if(!section || section.lanes.backward)return;
  if(section.kind==='freeway' || section.kind==='transition')return 'slab';
  if(section.kind==='ramp')return 'ramp';
}

export function pavementCoordinates(mesh:BufferGeometry,item:LayoutObject) {
  const finish=bayFinish(item);
  if(!finish)return;
  const coords:number[]=[];
  const section=southBayPaintSection(item);
  const profile=finish==='divided'?regionalSection(item.id):undefined;
  if(section) {
    const edge=section.lanes.forward*3.65/2;
    for(const {left,right,station} of deckStations(item,section)) {
      for(const lateral of [left,right])coords.push(station,lateral+edge,edge*2);
    }
  } else {
    const pos=mesh.getAttribute('position');
    let station=profile?.station??0;
    for(let i=0;i<pos.count;i+=2) {
      const width=Math.hypot(pos.getX(i+1)-pos.getX(i),pos.getZ(i+1)-pos.getZ(i));
      if(i)station+=Math.hypot(pos.getX(i)+pos.getX(i+1)-pos.getX(i-2)-pos.getX(i-1),
        pos.getZ(i)+pos.getZ(i+1)-pos.getZ(i-2)-pos.getZ(i-1))/2;
      if(profile){
        // Match cityRoadPaint's surveyed width fractions on mitered rows.
        const half=profile.width/2,carriage=profile.lanes/2*profile.laneWidth;
        coords.push(station,-half,carriage,station,half,carriage);
      }else coords.push(station,0,width,station,width,width);
    }
  }
  mesh.setAttribute('bayDeck',new Float32BufferAttribute(coords,3));
  if(profile||section){
    const gap=finish==='ramp'?5:0;
    const begin=profile?.begin??gap,end=section?southBayTerminal(section)-gap:profile!.end;
    const limits=new Float32Array(coords.length/3*2);
    for(let i=0;i<limits.length;i+=2){limits[i]=begin;limits[i+1]=end}
    mesh.setAttribute('bayPaintRun',new Float32BufferAttribute(limits,2));
  }
}

// UVs stay in road metres around a bend. Filtering removes grooves before
// they can shimmer. The base aggregate and the wet-road layer remain intact.
export function deckFinish(surface:Compile,kind:ReturnType<typeof bayFinish>):Compile {
  if(!kind)return surface;
  const cycle=kind==='cycle', concrete=kind!=='ramp';
  return (shader,renderer)=>{
    surface(shader,renderer);
    if(!cycle){
      shader.vertexShader='attribute vec2 bayPaintRun; varying vec2 vBayRun;\n'+
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBayRun = bayPaintRun;');
      shader.fragmentShader='varying vec2 vBayRun;\n'+shader.fragmentShader;
    }
    shader.vertexShader='attribute vec3 bayDeck; varying vec3 vBayDeck;\n'+
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBayDeck = bayDeck;');
    shader.fragmentShader='varying vec3 vBayDeck;\n'+
      shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        float nearBay = 1. - smoothstep(40., 175., length(vViewPosition));
        float sBay = vBayDeck.x;
        float yBay = ${kind==='divided'?'abs(vBayDeck.y)-.80':'vBayDeck.y'};
        float edgeBay = min(yBay,vBayDeck.z-yBay);
        float aaBay = max(.001, fwidth(yBay));
        float shoulderBay = 1. - smoothstep(-.10-aaBay,aaBay,edgeBay);
        // The local road scan provides roughness and normals even on pale
        // concrete. Preserve broad panel colour while keeping its fine grain.
        vec3 baseBay = diffuseColor.rgb;
        ${concrete ? `
          float grainBay = clamp(dot(baseBay,vec3(.28,.58,.14)),.08,.76);
          baseBay = mix(baseBay,vec3(.50,.464,.404)*(.68+.77*grainBay),.68);
          vec2 pitchBay=vec2(${cycle?'2.6,1000.':'4.5,3.65'});
          vec2 slabBay=vec2(sBay,yBay);
          vec2 gapBay=abs(fract(slabBay/pitchBay+.5)-.5)*pitchBay;
          vec2 pixelBay=max(vec2(.002),fwidth(slabBay));
          vec2 seamBay=(1.-smoothstep(vec2(.006),vec2(.012)+pixelBay,gapBay))*min(vec2(1.),.023/pixelBay);
          float sawBay=max(seamBay.x,seamBay.y);
          vec2 panelBay=mod(floor(slabBay/pitchBay),127.);
          float tintBay=fract(sin(dot(panelBay,vec2(5.345,9.625)))*1761.7)-.5;
          float tineBay=sin(yBay*264.)*(1.-smoothstep(.003,.014,aaBay));
          baseBay*=1.+nearBay*(tintBay*.082-sawBay*.52+tineBay*.022);
        ` : `
          // Reduce mottling on the new asphalt without replacing the scan.
          baseBay=mix(baseBay,vec3(.079,.082,.083),.33);
        `}
        ${cycle ? `
          float medianBay=abs(yBay-.5*vBayDeck.z);
          float dashBay=abs(fract(sBay/3.+.5)-.5)*3.;
          float stripeBay=(1.-smoothstep(.046,.058+aaBay,medianBay))*min(1.,.11/aaBay);
          stripeBay*=1.-smoothstep(.45,.49+fwidth(sBay),dashBay);
          baseBay=mix(baseBay,vec3(.86,.54,.07),stripeBay);
        ` : `
          float tyreBay=abs(fract(yBay/3.65)-.5)*3.65;
          float wearBay=1.-smoothstep(.085,.48+aaBay,abs(tyreBay-.79));
          float dustBay=1.-smoothstep(-2.4,-.4,edgeBay);
          baseBay*=1.-.10*nearBay*wearBay*(1.-shoulderBay)-.22*shoulderBay;
          baseBay+=vec3(.047,.036,.019)*dustBay*nearBay;
          // Pair of studs centred between the ends of consecutive 3/9 m
          // ramp dashes or 4/14 m freeway dashes. Never mark a single lane,
          // solid edge line, or the open ends of a merging ramp.
          float alongBay=max(.002,fwidth(sBay));
          float runBay=min(sBay-vBayRun.x,vBayRun.y-sBay);
          float fadeBay=nearBay*smoothstep(.15,1.,runBay);
          float gapCentreBay=${concrete?'abs(mod(sBay-2.,14.)-7.)':'abs(mod(sBay-1.5,9.)-4.5)'};
          float dividerBay=abs(mod(yBay+1.825,3.65)-1.825);
          vec2 pixelPairBay=vec2(alongBay,aaBay);
          vec2 spotBay=1.-smoothstep(vec2(.04),vec2(.066)+pixelPairBay,vec2(abs(gapCentreBay-.28),dividerBay));
          spotBay*=min(vec2(1.),vec2(.11)/pixelPairBay);
          float studBay=spotBay.x*spotBay.y*fadeBay*step(1.,edgeBay);
          baseBay=mix(baseBay,vec3(.76,.75,.68),studBay);
          // Filter the milled edge grooves before the pitch falls below one
          // screen pixel. Keep the existing yellow and white line geometry.
          float bandBay=1.-smoothstep(.15,.19+aaBay,abs(edgeBay+.48));
          float grooveBay=1.-smoothstep(.04,.065+alongBay,abs(mod(sBay,.34)-.17));
          baseBay*=1.-.34*grooveBay*bandBay*fadeBay*(1.-smoothstep(.035,.18,alongBay));
        `}
        diffuseColor.rgb=baseBay;
      }`);
  };
}

// Reuse the three terrain textures already resident for the satellite
// surface. The authored shoreline overrides the old survey's water mask.
export function bayBankFinish(surface:Compile,maps:GroundDetail|null):Compile {
  return (shader,renderer)=>{
    surface(shader,renderer);
    if(maps)Object.assign(shader.uniforms,{
      baySoil:{value:maps.soil},bayTurf:{value:maps.grass},bayStone:{value:maps.rock},
    });
    shader.fragmentShader=(maps?'uniform sampler2D baySoil,bayTurf,bayStone;\n':'')+
      shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      {
        float weightBay=1.-smoothstep(65.,210.,length(vViewPosition));
        float shoreBay=landPoint.y+.42*clump+.14*grain;
        float beachBay=(1.-smoothstep(.18,1.05,shoreBay))*(1.-smoothstep(.18,.72,slope));
        float soakedBay=1.-smoothstep(.06,.34,shoreBay);
        vec3 soilBay=diffuseColor.rgb;
        ${maps ? `
          if(weightBay>0.){
            vec2 uvBay=landPoint.xz;
            vec4 turfBay=texture2D(bayTurf,mat2(.8,.6,-.6,.8)*uvBay/2.45);
            vec4 bareBay=texture2D(baySoil,uvBay/4.);
            vec4 rockBay=texture2D(bayStone,vec2(dot(uvBay,vec2(.80,.60)),landPoint.y+.21*uvBay.y)/3.3);
            float barePatchBay=max(max(beachBay,bareSoil),smoothstep(.02,.29,drift+.46*clump));
            vec3 sunGrassBay=mix(turfBay.rgb,turfBay.rgb*vec3(1.8,1.16,.77),dry);
            vec3 strataBay=mix(sunGrassBay,bareBay.rgb,barePatchBay);
            soilBay=mix(soilBay,mix(strataBay,rockBay.rgb,rock),.68*weightBay);
          }
        ` : ''}
        soilBay=mix(soilBay,vec3(.45,.335,.21)*(1.+grain*.67+clump*.58),beachBay*.52);
        diffuseColor.rgb=soilBay*(1.-.42*soakedBay);
        roughnessFactor=mix(roughnessFactor,.48,soakedBay);
      }`);
  };
}
