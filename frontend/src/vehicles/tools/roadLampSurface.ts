import { timecarEmission, timecarTurnClearance } from "./timecarLamps.ts";
import { emsLensMaterial } from "../ems/optics.ts";
import { s730LensMaterial } from "../s730/optics.ts";
import { valleyLensMaterial } from "../valley/optics.ts";
import { charger70Optics } from "./charger70Lamps.ts";
import { fitLensCoordinates } from "./fitLensCoordinates.ts";
import { ae86BeamClear, ae86BeamOpen } from "./ae86Beam.ts";
import { ae86Optics } from "./ae86Lamps.ts";
import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, InstancedBufferAttribute, LinearFilter, RedFormat, ShaderMaterial, Vector3 } from "three";
import { AE_HINGE, bytes, lensGeometry, lensProfiles, type RoadLensProfile } from "./roadLensData.ts";

// Staging assemblies with no separate signal draw share the outer edge
// of each measured pair. Use referenced vertices only. Some rear atlases
// retain unused vertices from reverse lights and other nearby chambers.
export function fitTurnEdges(geometry: BufferGeometry) {
  const p = geometry.getAttribute("position"), roles = geometry.getAttribute("lensRole");
  const index = geometry.getIndex()!.array;
  const edges = new BufferAttribute(new Float32Array(p.count), 1);
  const widths = Array.from({ length: 4 }, () => ({ min: Infinity, max: -Infinity }));
  const dedicated = [false, false, false, false];
  const pair = (i: number) => (p.getX(i) > 0 ? 0 : 1) + (roles.getX(i) === 4 ? 2 : 0);
  for (const i of index) {
    const role = roles.getX(i);
    if (role === 6 || role === 7) dedicated[(p.getZ(i) > 0 ? 0 : 2) + role - 6] = true;
    if (role !== 1 && role !== 4) continue;
    const range = widths[pair(i)], x = Math.abs(p.getX(i));
    range.min = Math.min(range.min, x);
    range.max = Math.max(range.max, x);
  }
  for (const i of index) {
    const role = roles.getX(i);
    if (role !== 1 && role !== 4) continue;
    if (dedicated[pair(i)]) continue;
    const { min, max } = widths[pair(i)];
    if (max - min > .003) edges.setX(i, (Math.abs(p.getX(i)) - min) / (max - min));
  }
  return edges;
}

function surfaceMaterial(profile: RoadLensProfile | BufferGeometry, mask?:DataTexture) {
  const mapped = profile instanceof BufferGeometry && (valleyLensMaterial(profile) ?? s730LensMaterial(profile) ?? emsLensMaterial(profile));
  if (mapped) return mapped;
  const ae86 = profile === lensProfiles.ae86;
  const charger = profile === lensProfiles.charger70;
  const brz = profile === lensProfiles.brz;
  const fitted = brz || profile === lensProfiles.camaro;
  const gr = profile === lensProfiles.supra ? 0 :
    profile instanceof BufferGeometry ? profile.userData.grLensOffset : undefined;
  const backup = profile instanceof BufferGeometry && (profile.userData.pickupReverse || profile.userData.reverseLamps);
  return new ShaderMaterial({
    uniforms:{...(backup ? {reversePower:{value:0}} : {}),hinge:{value:new Vector3(...AE_HINGE)},redMask:{value:mask}},
    defines: { ...(backup ? { REVERSE_LAMPS:1 } : {}),
      ...(profile instanceof BufferGeometry ? { MEASURED_COVER:1 } : {}),
      ...(profile instanceof BufferGeometry && profile.userData.trxLamps ? { TRX_LAMPS:1 } : {}),
      ...(profile instanceof BufferGeometry && profile.userData.tacticalLamps ? { TACTICAL_LAMPS:1 } : {}),
      ...(profile instanceof BufferGeometry && profile.userData.camryLamps ? { CAMRY_LAMPS:1 } : {}),
      ...(profile instanceof BufferGeometry && profile.userData.model3Lamps ? { MODEL3_LAMPS:1 } : {}),
      ...(profile instanceof BufferGeometry && profile.userData.moldedLenses ? { MOLDED_LENSES:1 } : {}),
      ...(mask ? { PROFILE_RED_MASK:1 } : {}), ...(ae86 ? { AE86_OPTICS:1 } : {}),
      ...(charger ? { CHARGER_OPTICS:1 } : {}),
      ...(profile === lensProfiles.timecar ? { TIMECAR_OPTICS:1 } : {}),
      ...(fitted ? { PROJECTOR_OPTICS:1 } : ae86 || charger ? {} : { FITTED_LENSES:1 }),
      ...(profile === lensProfiles.skyline34 ? { SKYLINE_OPTICS:1 } : {}),
      ...(profile === lensProfiles.supra ? { SUPRA_PLATE:1 } : {}),
      ...(typeof gr === "number" ? { GR_LENS_HEIGHT:gr.toFixed(3) } : {}) },
    transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,
    // Slope bias on edge-on cell walls shines through the Time Machine's
    // exhausts. The fitted panes already sit in front of their reflectors.
    polygonOffset:true,polygonOffsetFactor:profile === lensProfiles.timecar ? 0 : -2,polygonOffsetUnits:-3,toneMapped:false,
    vertexShader:`
      uniform vec3 hinge;
      #ifdef SEMI_HITCH
        uniform mat4 semiHitch;
        uniform bool semiParked;
      #endif
      #ifdef REVERSE_LAMPS
        uniform float reversePower;
      #endif
      #ifdef CHARGER_OPTICS
        varying vec4 chargerPane;
      #endif
      #if defined(AE86_OPTICS) || defined(CHARGER_OPTICS) || defined(TIMECAR_OPTICS)
        attribute float reversing;
      #endif
      attribute float lensRole;
      attribute vec4 lampState;
      attribute float lift;
      #ifdef AE86_OPTICS
        attribute float rightLift;
      #endif
      #ifdef POPUP_LAMPS
        uniform vec2 popupPower;
      #endif
      #if defined(AE86_OPTICS) || defined(PROJECTOR_OPTICS) || defined(SUPRA_PLATE)
        attribute float lostCovers;
      #endif
      #ifdef FITTED_LENSES
        attribute vec2 lensLocal;
      #endif
      varying vec4 lightColor;
      #ifdef MEASURED_COVER
        attribute float turnEdge;
        varying float turnFlash;
      #endif
      #if defined(PROJECTOR_OPTICS) || defined(FITTED_LENSES)
        varying vec4 optic;
      #endif
      #ifdef AE86_OPTICS
        varying vec3 pane;
        varying vec3 intensity;
      #endif
      #ifdef PROFILE_RED_MASK
        varying vec2 lensUV;
        varying float masked;
      #endif
      void main() {
        #ifdef PROFILE_RED_MASK
          lensUV=uv;
          masked=(lensRole==4. || lensRole==8. || lensRole==9.) ? 1. : 0.;
        #endif
        vec3 p=position;
        float lidAngle=lift;
        #ifdef AE86_OPTICS
          if(p.x<0.) lidAngle=rightLift;
        #endif
        float night=lampState.x, brake=lampState.y, l=lampState.z, r=lampState.w;
        // A separate inner high beam uses the same projector optics.
        float code=lensRole==12. ? (night>1.5 ? 1. : 0.) : lensRole;
        #ifdef MEASURED_COVER
          turnFlash = (p.x > 0. ? l : r) > 1.5 ? turnEdge : 0.;
        #endif
        #ifdef POPUP_LAMPS
          // Measured faces are baked at full extension. Never leave an
          // illuminated disc suspended over a retracting pod.
          if(code==1. && (p.x>0. ? popupPower.x : popupPower.y)<1.) {
            gl_Position=vec4(2.,2.,2.,1.);
            return;
          }
        #endif
        // The low signal pair in the AE86 front cover lives ahead of
        // the fixed side lamps. Keep upper stops, tail and trunk lights.
        #if defined(AE86_OPTICS) || defined(PROJECTOR_OPTICS) || defined(SUPRA_PLATE)
          #ifdef SUPRA_PLATE
          bool frontCover = false;
          bool rearCover = code == 10.;
          #else
          bool frontCover = code == 3. || ((code == 6. || code == 7.) && p.z > 2.);
          bool rearCover = code == 5. && p.y < .6;
          #endif
          if ((frontCover && mod(lostCovers, 2.) > .5) || (rearCover && mod(lostCovers, 4.) > 1.5)) {
            gl_Position = vec4(2., 2., 2., 1.);
            return;
          }
        #endif
        vec3 warm=vec3(1.0,.90,.70), amber=vec3(1.0,.31,.018);
        vec4 tail=brake>.5 ? vec4(1.,.018,.009,.93) : vec4(.71,.012,.006,night>.5 ? .42 : 0.);
        lightColor=vec4(0.);
        if(code==1. || code==2.) lightColor=vec4(warm,night>.5 ? .88 : 0.);
        bool hinged=code==2.;
        if(code==3.) lightColor=vec4(1.,.60,.19,night==1. ? .78 : 0.);
        #if defined(MODEL3_LAMPS) || defined(CAMRY_LAMPS)
          if(code==13.) lightColor=vec4(.84,.004,.008,night>.5 ? .76 : 0.);
        #endif
        #ifdef MODEL3_LAMPS
          if(code==14.) lightColor=vec4(.77,.89,1.,night>.5 ? .9 : 0.);
          if(code==3.) lightColor=vec4(.94,.97,1.,night==1. ? .86 : 0.);
        #endif
        if(code==4.) lightColor=tail;
        if(code==5.) lightColor=vec4(1.,.018,.009,brake*.91);
        if(code==6. || code==7.) lightColor=vec4(amber,(code==6. ? l : r)>1.5 ? .92 : 0.);
        if(code==8. || code==9.) {
          float turn=code==8. ? l : r;
          lightColor=turn<.5 ? tail : vec4(1.,.025,.009,turn>1.5 ? .94 : 0.);
        }
        #ifdef REVERSE_LAMPS
          if(code==11.) lightColor=vec4(.90,.94,1.,.92*reversePower);
        #endif
        if(code==10.) lightColor=vec4(.89,.81,.63,night>.5 ? .49 : 0.);
        #ifdef TRX_LAMPS
          if(code==3.) lightColor=vec4(.96,.94,.87,night==1. ? .82 : 0.);
          if(code==13.) lightColor=vec4(amber,night>.5 ? .81 : 0.);
          if(code==14.) lightColor=vec4(.94,.012,.005,night>.5 ? .70 : 0.);
          if(code==15.) lightColor=vec4(amber,(p.x>0. ? l : r)>1.5 ? .93 : 0.);
        #endif
        #ifdef FITTED_LENSES
          optic = vec4(lensLocal, code, night);
          #ifdef TACTICAL_LAMPS
            optic.z = lensRole;
            if (lensRole==13.) lightColor=vec4(amber,night>.5 ? .92 : 0.);
          #endif
          #ifdef TIMECAR_OPTICS
            optic.xy=vec2(abs(p.x),p.y);
            if ((code==6. || code==7.) && p.z< -1.97) p.z-=${timecarTurnClearance};
            if (code==11.) lightColor=vec4(.9,.95,1.,.95*reversing);
          #endif
          #ifdef MODEL3_LAMPS
            if (code==14. || code==6. || code==7.) optic.xy=vec2(abs(p.x),p.y);
          #endif
          #ifdef CAMRY_LAMPS
            // The lower light guides switch from white to amber. Leave the
            // selected side dark between flashes, including on high beam.
            if (code==6. || code==7.) {
              float signal=code==6. ? l : r;
              bool running=p.z>2. && night>.5 && signal<.5;
              if (running) lightColor=vec4(.81,.92,1.,.85);
              optic.xy=vec2(abs(p.x-.00109),running ? 1. : 0.);
            }
            if (code==11.) optic.xy=vec2(abs(p.x-.00109)-.445,p.y-.874);
            if (code==3.) {
              optic.xy=vec2(abs(p.x-.00109)-.6925,p.y-.3195);
              lightColor=vec4(.94,.97,1.,night==1. ? .88 : 0.);
            }
          #endif
          #ifdef SKYLINE_OPTICS
            // Low beams use the outer projectors. The inner pair adds high beam.
            if (code==1. && abs(p.x)<.54 && night<1.5) lightColor.a=0.;
            if (code==4.) {
              vec2 q=vec2(abs(p.x),p.y);
              optic.xy=q.x>.54 ? (q-vec2(.650,.172))/.096 : (q-vec2(.457,.152))/.073;
            }
          #endif
          #ifdef GR_LENS_HEIGHT
            // The factory bake splits the outer end off as a turn signal.
            // Reunite it with the rest of the light guide on all three kits.
            if (p.z < 0. && (code==4. || code==6. || code==7.)) {
              optic=vec4(abs(p.x), p.y - GR_LENS_HEIGHT, 4., p.x>0. ? l : r);
              lightColor=tail;
            }
          #endif
        #endif
        #ifdef PROJECTOR_OPTICS
          // Local metres, mirrored about the imported lamp centreline. Keep
          // the lower stops tied to the bumper, independent of the signals.
          float x = abs(p.x + ${brz ? ".004" : ".023"});
          optic = vec4(x, p.y, code, night);
          // The plate bulbs move with the BRZ trunk. On the Camaro only
          // the upper stop is on the trunk. Keep the diffuser lights fixed.
          hinged=${brz ? "code==10." : "code==5. && p.y>.8"};
          if(code==5.){
            bool lower = p.y < .6;
            // Centre, height and pitch of the stop cells. The BRZ has four
            // bulbs in its lower lens and four larger units under the glass.
            vec3 strip = ${brz
              ? "lower ? vec3(.0098,.2527,.0178) : vec3(.0066,.9865,.0457)"
              : "lower ? vec3(-.023,.4555,.019) : vec3(-.023,.9965,.0195)"};
            optic.xy = (p.xy-strip.xy) / vec2(strip.z,.012);
          }
        #endif
        #ifdef AE86_OPTICS
          // The fitted Mesa reflector takes over the factory fog circuit.
          if(code == 3. && lostCovers >= 4.) lightColor.a = 0.;
          pane = code == 4. || code == 6. || code == 7. ? p : vec3(0.);
          // Keep both signals independent when the brakes or tails are on.
          intensity = vec3(tail.a, (p.x > -.029 ? l : r) > 1.5 ? .95 : 0., reversing);
          if (code == 2. && night > .5) {
            float clearance = smoothstep(${ae86BeamClear}, ${ae86BeamOpen}, -lidAngle);
            lightColor = night > 1.5 ? vec4(1.,.98,.90,.99) : vec4(warm,.83);
            lightColor.a *= clearance;
          }
        #endif
        #ifdef CHARGER_OPTICS
          chargerPane=vec4(p,code);
          lightColor=vec4(night,brake,p.x>0. ? l : r,reversing);
        #endif
        if(hinged && lidAngle!=0.) {
          vec3 d=p-hinge;
          p=hinge+vec3(d.x,cos(lidAngle)*d.y-sin(lidAngle)*d.z,sin(lidAngle)*d.y+cos(lidAngle)*d.z);
        }
        #ifdef SEMI_HITCH
          if (position.z < 0.) {
            // A disconnected van has no brake, indicator or reverse feed.
            if (semiParked) { gl_Position=vec4(2.,2.,2.,1.); return; }
            p = (semiHitch * vec4(p, 1.)).xyz;
          }
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec4 lightColor;
      #ifdef MEASURED_COVER
        varying float turnFlash;
      #endif
      #if defined(PROJECTOR_OPTICS) || defined(FITTED_LENSES)
        varying vec4 optic;
      #endif
      #ifdef AE86_OPTICS
        varying vec3 pane;
        varying vec3 intensity;
      #endif
      #ifdef PROFILE_RED_MASK
        uniform sampler2D redMask;
        varying vec2 lensUV;
        varying float masked;
      #endif
      #ifdef CHARGER_OPTICS
        varying vec4 chargerPane;
        ${charger ? charger70Optics : ""}
      #endif
      ${ae86 ? ae86Optics : ""}
      ${profile === lensProfiles.timecar ? timecarEmission : ""}
      #ifdef GR_LENS_HEIGHT
        float segment(vec2 p, vec2 a, vec2 b) {
          vec2 axis=b-a;
          return length(p-a-axis*clamp(dot(p-a,axis)/dot(axis,axis),0.,1.));
        }
        // Measured centre lines in metres. Leave the chrome, gaps and
        // optical texture visible through the red polycarbonate.
        vec4 grLight(vec2 p, float power, float signal) {
          vec2 a=vec2(.513,.772), b=vec2(.669,.771), c=vec2(.692,.758);
          vec2 d=vec2(.715,.706), e=vec2(.558,.731);
          float inner=segment(p,vec2(.316,.769),vec2(.488,.771));
          float edge=min(min(segment(p,a,b),segment(p,b,c)),segment(p,c,d));
          edge=min(edge,min(segment(p,d,e),segment(p,e,a)));
          float blur=clamp(length(fwidth(p)),.001,.014);
          float dist=min(inner+.002,edge);
          float tube=1.-smoothstep(.006,.009+blur,dist);
          float glow=1.-smoothstep(.008,.025+blur,dist);
          float turn=1.-smoothstep(.006,.009+blur,segment(p,vec2(.569,.752),vec2(.677,.739)));
          if(signal>1.5 && turn>.01) return vec4(1.,.235,.005,.96*turn);
          bool stop=power>.8;
          float strength=stop ? .97 : .72;
          return vec4(stop ? vec3(1.,.008,.003) : vec3(.69,.001,.004),
            power>.01 ? strength*(.71*tube+.20*glow+.08) : 0.);
        }
      #endif
      void main(){
        vec4 lit=lightColor;
        #ifdef CHARGER_OPTICS
          lit=chargerLens(chargerPane,lightColor);
        #endif
        #if defined(PROJECTOR_OPTICS) || defined(FITTED_LENSES)
          #ifdef GR_LENS_HEIGHT
            if (abs(optic.z-4.)<.5) {
              gl_FragColor=grLight(optic.xy,lit.a,optic.w);
              #include <colorspace_fragment>
              return;
            }
          #endif
          #ifdef MEASURED_COVER
            // A turn-only input has no headlight/tail alpha. Draw its
            // segment first, leaving the inner brake and high stop alone.
            if (turnFlash > .70) {
              gl_FragColor=vec4(1.,.245,.009,.96);
              #include <colorspace_fragment>
              return;
            }
          #endif
          if(lit.a<.01) discard;
          // One role per triangle. Perspective interpolation can land a few
          // ulps off the integer even on an otherwise uniform face.
          float role=floor(optic.z+.5);
          #ifdef TACTICAL_LAMPS
            // The projected coordinates follow each cutout, positive outboard.
            // A second reflector comes on inboard of the low beam on high.
            vec2 cell=optic.xy;
            if (role==13.) {
              lit.a*=1.-.52*smoothstep(.48,1.,abs(cell.y));
            } else if (role==12.) {
              // High-beam flood pair. Keep the black bezel and fade the
              // six individual reflectors into a single patch at distance.
              vec2 face=abs(cell);
              vec2 led=cell*vec2(1.5,1.);
              vec2 delta=fract(led+vec2(.5,0.))-.5;
              float detail=1.-smoothstep(.20,.55,max(fwidth(led.x),fwidth(led.y)));
              float hot=mix(.78,1.-smoothstep(.14,.46,length(delta)),detail);
              lit.rgb=mix(vec3(.60,.77,1.),vec3(1.,.99,.94),hot);
              lit.a=(.54+.46*hot)*(1.-smoothstep(.78,.92,max(face.x,face.y)));
            } else if (role==1.) {
              vec2 q=cell*vec2(2.12,1.);
              float low=length(q-vec2(.96,0.));
              float high=length(q+vec2(.96,0.));
              float radius=optic.w>1.5 ? min(low,high) : low;
              float core=1.-smoothstep(.18,.78,radius);
              float ring=1.-smoothstep(.04,.15,abs(radius-.76));
              lit.rgb=mix(vec3(.65,.81,1.),vec3(1.,.98,.90),core);
              lit.a=min(1.,.94*core+.72*ring+.18*(1.-smoothstep(.7,1.,radius)));
            } else if (role==4. || role==11.) {
              float radius=length(cell);
              float core=1.-smoothstep(.24,.91,radius);
              lit.rgb+=vec3(.13,.06,.02)*core*step(.8,lit.a);
              lit.a*=(.8+.2*core)*(1.-smoothstep(.84,1.,radius));
            } else {
              float pitch=cell.x*3.;
              float detail=1.-smoothstep(.17,.55,fwidth(pitch));
              lit.a*=.9-.1*detail*cos(6.2831853*pitch);
            }
            gl_FragColor=lit;
            #include <colorspace_fragment>
            return;
          #endif
          #ifdef TIMECAR_OPTICS
            tcLight(optic.xy,role,lit);
            gl_FragColor=lit;
            #include <colorspace_fragment>
            return;
          #endif
          #ifdef SKYLINE_OPTICS
            if (role==4.) {
              // Dim annular running lights, with a broader red area on the brake.
              // The inner openings have their own amber turn-signal geometry.
              float radius=length(optic.xy);
              float blur=clamp(fwidth(radius),.025,.24);
              float ring=1.-smoothstep(.052,.125+blur,abs(radius-.786));
              float rim=1.-smoothstep(.92,1.+blur,radius);
              float brake=step(.8,lit.a);
              lit.rgb=mix(vec3(.64,.002,.006),vec3(1.,.014,.004),brake);
              lit.a=rim*mix(.29+.49*ring,.73+.26*ring,brake);
              gl_FragColor=lit;
              #include <colorspace_fragment>
              return;
            }
          #endif
          #if defined(MODEL3_LAMPS) || defined(CAMRY_LAMPS)
            if(role==13.) role=4.;
          #endif
          #ifdef CAMRY_LAMPS
            if(role==11.) {
              // Let the backing show at the edge of the 85 mm clear cell.
              // Fade the ridges before they become subpixel in a chase view.
              float focus=1.-smoothstep(.004,.039,length(optic.xy*vec2(.89,1.91)));
              float pitch=optic.x/.009;
              float ridge=(1.-smoothstep(.16,.52,fwidth(pitch)))*cos(6.2831853*pitch);
              lit.rgb=mix(vec3(.50,.63,.76),vec3(1.,.99,.94),focus);
              lit.a*=.26+.62*focus+.11*ridge;
            }
            if(role==3.) {
              float radius=length(optic.xy);
              float core=1.-smoothstep(.010,.042,radius);
              lit.a*=.10+.90*core;
            }
            if(role==6. || role==7.) {
              float pitch=optic.x/.015;
              float detail=1.-smoothstep(.16,.52,fwidth(pitch));
              float cell=.5+.5*cos(pitch*6.2831853);
              if(optic.y<.5) lit.rgb=vec3(1.,.25+.12*detail*cell,.007);
              lit.a*=1.-.4*detail*(1.-cell);
            }
          #endif
          #ifdef MODEL3_LAMPS
            // Keep the body of the light guide visible around its bright
            // lower edge. Fade the individual optics at driving distance.
            if(role==14. || role==6. || role==7.) {
              float pitch=optic.x/.011;
              float detail=1.-smoothstep(.15,.58,fwidth(pitch));
              float cell=.5+.5*cos(pitch*6.2831853);
              if(role==14.) {
                float edge=.696+max(0.,optic.x-.73)*.72;
                float filament=1.-smoothstep(.003,.016+fwidth(optic.y),abs(optic.y-edge));
                lit.rgb=mix(vec3(.36,.56,.79),vec3(.92,.97,1.),filament);
                lit.a=.46+.48*filament+.06*detail*cell;
              } else {
                lit.rgb=vec3(1.,.237+.13*detail*cell,.008);
                lit.a=.84+.13*detail*cell;
              }
            }
          #endif
          if(role==1.){
            // Light the projector and its ring while preserving the chrome
            // and dividers under the rest of the original clear cover.
            #ifdef FITTED_LENSES
              float radius=length(optic.xy);
            #else
              float radius=length(optic.xy - ${brz ? "vec2(.668,.589)" : "vec2(.687,.742)"});
            #endif
            float core=1.-smoothstep(.009,.038,radius);
            float halo=1.-smoothstep(.002,.009,abs(radius-.038));
            ${brz ? "if(optic.w>1.5) core=max(core,1.-smoothstep(.009,.048,length(optic.xy-vec2(.502,.572))));" : ""}
            #ifdef FITTED_LENSES
              if(optic.w>1.5) core=max(core,1.-smoothstep(.013,.054,radius));
            #endif
            lit.rgb=mix(vec3(.94,.86,.70),vec3(.93,.97,1.),max(core,halo));
            lit.a=min(1.,.12+.88*core+.71*halo+.23/(1.+radius*16.));
            #ifdef SKYLINE_OPTICS
              // Blend the projector rim into the reflector instead of a hard disc.
              lit.a*=1.-smoothstep(.036,.050,radius);
            #endif
            #ifdef MEASURED_COVER
              // These imported covers often span chrome and several bulbs.
              // Confine the BRZ ring to its projector. Resolve the separator
              // at inspection distance and filter it out at driving distance.
              float footprint=max(.0005,fwidth(radius));
              float detail=1.-smoothstep(.003,.012,footprint);
              float edge=1.-smoothstep(.044,.050+min(.008,footprint),radius);
              float gap=smoothstep(.017,.027,radius)*(1.-smoothstep(.027,.035,radius));
              float bezel=detail*gap*(optic.w>1.5 ? .35 : .82);
              lit.rgb=mix(lit.rgb,vec3(.025,.037,.051),bezel);
              #ifdef MOLDED_LENSES
                // Let the bowl read through the lens. A cooler rim surrounds
                // the white projector, with a wider hot spot on high beam.
                lit.rgb=mix(vec3(.62,.77,.97),vec3(1.,.99,.95),core);
                lit.a=edge*min(1.,.055+.96*core+.46*halo)*(1.-.67*bezel);
              #else
                lit.a=edge*max(bezel,min(1.,.045+.98*core+.94*halo));
              #endif
            #endif
          }
          if(role==5.){
            // Filter out subpixel LED spacing at driving distance.
            float coverage=1.-smoothstep(.18,.55,fwidth(optic.x));
            float index=floor(optic.x);
            ${brz ? "index=clamp(index,-2.,1.);" : ""}
            vec2 cell=vec2((optic.x-index-.5)*2.6,optic.y);
            float hot=mix(.31,1./(1.+5.*dot(cell,cell)),coverage);
            lit.rgb=vec3(.82,.004,.002)+vec3(.67,.23,.094)*hot;
          }
          if(role==4. || role==8. || role==9.){
            vec2 facets=optic.xy*vec2(530.,890.);
            vec2 contrast=1.-smoothstep(vec2(1.),vec2(3.),fwidth(facets));
            float prism=dot(contrast*cos(facets),vec2(.078,.065));
            #ifdef FITTED_LENSES
              // The turn chamber takes priority over braking. Preserve its
              // off phase, and keep the dim running lights free of hot LEDs.
              if(lit.a>.8){
                vec2 pitch=optic.xy/.019;
                vec2 span=fwidth(pitch);
                float detail=1.-smoothstep(.18,.55,max(span.x,span.y));
                vec2 led=(fract(pitch+.5)-.5)*2.6;
                float hot=mix(.12,1./(1.+5.*dot(led,led)),detail);
                #ifdef MOLDED_LENSES
                  // Keep red pigment between the diodes under braking;
                  // a dim running lamp leaves the molded substrate visible.
                  lit.rgb=mix(vec3(.87,.004,.001),vec3(1.,.074,.012),hot);
                  lit.a*=.84+.16*hot;
                #else
                  lit.rgb+=vec3(.28,.16,.055)*hot;
                #endif
              }
            #endif
            lit.rgb*=.95+prism;
            lit.a*=.90+prism*.42;
          }
        #endif
        #ifdef AE86_OPTICS
          float x = abs(pane.x + .029);
          bool rear = pane.z < -1.88;
          bool front = pane.z > 1.77;
          if (rear || front) {
            bool reverseCell = ae86Reverse(pane);
            bool amber = front || (x >= .64 && x <= .725);
            // Leave the reflector and the walls between the cups dark.
            bool red = (x >= .337 && x <= .425) || (x >= .521 && x <= .626) ||
              (x >= .435 && x <= .510 && pane.y >= .697);
            if (rear && !amber && !red && !reverseCell) discard;
            float power = reverseCell ? .94 * intensity.z : amber ? intensity.y : intensity.x;
            if (power < .01) discard;
            float glow = filament(pane);
            float pattern = ribbing(pane);
            vec3 pigment = reverseCell ? vec3(.88,.93,1.) : amber ? vec3(1.,.215,.002) : vec3(1.,.004,.002);
            lit.rgb = pigment * (.7 + pattern + glow) + vec3(.52,.38,.12) * glow * glow;
            lit.a = min(1., power * (.79 + .18 * glow + pattern));
          }
        #endif
        #ifdef PROFILE_RED_MASK
          if(masked>.5) lit.a*=texture2D(redMask,lensUV).r;
        #endif
        if(lit.a<.01) discard;
        gl_FragColor=lit;
        #include <colorspace_fragment>
      }`,
  });
}

/** Shared measured lenses and beam states for road snapshots and garage tests. */
export function prepareRoadLampSurface(profile: RoadLensProfile | BufferGeometry, capacity: number, trunkPivot?: Vector3) {
  const geometry = profile instanceof BufferGeometry ? profile : lensGeometry(profile);
  const state = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const lift = new InstancedBufferAttribute(new Float32Array(capacity), 1);
  const rightLift = profile === lensProfiles.ae86 ? new InstancedBufferAttribute(new Float32Array(capacity), 1) : undefined;
  if (rightLift) geometry.setAttribute("rightLift", rightLift);
  const covers = profile === lensProfiles.ae86 || profile === lensProfiles.brz || profile === lensProfiles.camaro || profile === lensProfiles.supra
    ? new InstancedBufferAttribute(new Uint8Array(capacity), 1) : undefined;
  // The Charger bezels stay visible even with all circuits off. Reverse
  // belongs to each car independently, including when instance slots move.
  const housings = profile === lensProfiles.charger70;
  const reverse = profile === lensProfiles.ae86 || profile === lensProfiles.timecar || housings ? new InstancedBufferAttribute(new Uint8Array(capacity), 1) : undefined;
  if (reverse) geometry.setAttribute("reversing", reverse);
  if (covers) geometry.setAttribute("lostCovers", covers);
  geometry.setAttribute("lampState", state);
  geometry.setAttribute("lift", lift);
  const mask = !(profile instanceof BufferGeometry) && profile.mask ? new DataTexture(bytes(profile.mask), 128, 128, RedFormat) : undefined;
  if (mask) {
    mask.minFilter = mask.magFilter = LinearFilter;
    mask.needsUpdate = true;
  }
  const material = surfaceMaterial(profile, mask);
  if (material.defines.MEASURED_COVER) geometry.setAttribute("turnEdge", fitTurnEdges(geometry));
  if (material.defines.FITTED_LENSES && !material.defines.TACTICAL_LAMPS) {
    geometry.setAttribute("lensLocal", fitLensCoordinates(geometry));
  }
  if (trunkPivot && (profile === lensProfiles.brz || profile === lensProfiles.camaro)) {
    material.uniforms.hinge.value.copy(trunkPivot);
  }
  function write(slot: number, night: number, stop: number, left: number, right: number,
      angle: number, lost: number, reversing: boolean, rightAngle = angle) {
    const gear = Number(reversing);
    if (state.getX(slot) === night && state.getY(slot) === stop && state.getZ(slot) === left &&
        state.getW(slot) === right && lift.getX(slot) === Math.fround(angle) &&
        (!rightLift || rightLift.getX(slot) === Math.fround(rightAngle)) &&
        (!covers || covers.getX(slot) === lost) && (!reverse || reverse.getX(slot) === gear)) return false;
    state.setXYZW(slot, night, stop, left, right);
    lift.setX(slot, angle);
    rightLift?.setX(slot, rightAngle);
    covers?.setX(slot, lost);
    reverse?.setX(slot, gear);
    return true;
  }
  return { geometry, state, lift, covers, reverse, housings, material, write, upload() {
    if (rightLift) rightLift.needsUpdate = true;
    if (reverse) reverse.needsUpdate = true;
    if (covers) covers.needsUpdate = true;
    state.needsUpdate = lift.needsUpdate = true;
  }, dispose() {
    geometry.dispose();
    material.dispose();
    mask?.dispose();
  } };
}
