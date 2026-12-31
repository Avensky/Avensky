export const basinTakes = {
  facewash: {title:"Wash face",solo:true,duration:7.6,
    cues:[[1.76,"Cup water"],[2.61,"Clear tap"],[3.31,"Splash"],[4.16,"Cheeks"],
      [5.08,"Release"],[6.15,"Drip"],[7.6,"Rest"]]},
  collar: {title:"Check collar",solo:true,duration:6.4,mirror:true,
    cues:[[.83,"Look down"],[1.68,"Raise hands"],[2.3,"Find edges"],[3.55,"Smooth collar"],
      [4.26,"Release"],[5.48,"Check fit"],[6.4,"Rest"]]},
  makeup: {title:"Check makeup",solo:true,duration:7.2,mirror:true,
    cues:[[1.27,"Lean in"],[2.05,"Check eyes"],[3.42,"Dab cheek"],[4.24,"Release"],
      [5.41,"Other side"],[6.28,"Check smile"],[7.2,"Rest"]]},
  mirror: {mirror:true,title:"Practice in a mirror",solo:true,duration:7.8,
    cues:[[.87,"Find eye contact"],[2.17,"Wave"],[3.55,"Introduce yourself"],
      [4.82,"Open palm"],[6.32,"Nod"],[7.8,"Rest"]]},
  rinse: {title:"Rinse mouth",solo:true,duration:8.4,
    cues:[[1.62,"Catch water"],[2.43,"Clear tap"],[3.46,"Sip"],[4.92,"Swish"],[6.39,"Rinse out"],[8.4,"Rest"]]},
  brush: {title:"Brush teeth",solo:true,duration:10.8,
    cues:[[1.32,"Grip"],[1.93,"Lift"],[3.27,"Front teeth"],[5.3,"Change angle"],[7.02,"Last strokes"],[8.7,"Return"],[9.53,"Release"],[10.8,"Rest"]]},
  wash: {title:"Wash hands", solo:true, duration:8.6,
    cues:[[1.65,"Wet hands"],[3.16,"Rub palms"],[5.9,"Rinse"],[6.95,"Drip"],[8.6,"Rest"]]},
  dry: {title:"Dry hands", solo:true, duration:5.8,
    cues:[[1.28,"Reach"],[1.88,"Blot"],[2.9,"Press"],[3.91,"Pat dry"],[5.8,"Rest"]]},
};

export const rimHeight = .865, towelTop = .984, spout = .392;
function ramp(t,a,b) {
  const f = Math.max(0,Math.min(1,(t-a)/(b-a)));
  return f*f*(3-2*f);
}
const windowAt=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));

// Keep the faucet, hands and attention on one seekable clock.
export function basinPose(id,time,role) {
  const end=basinTakes[id].duration;
  const t=Math.min(end,Math.max(0,time));
  const active=windowAt(t,.14,1.36,end-1.47,end-.18);
  const flow=id==="wash"?windowAt(t,1.34,1.53,2.03,2.21)+windowAt(t,5.33,5.57,6.45,6.67):0;
  const blink=windowAt(t,.24,.33,.36,.52)+windowAt(t,end-1.09,end-1,end-.97,end-.81);
  if(id==="collar"){
    const down=windowAt(t,.19,.87,1.35,2.17);
    const check=windowAt(t,3.89,4.54,4.73,5.33);
    return {id,t,end,role,active,basin:true,gap:0,offset:0,flow:0,
      bow:.05*down,pitch:.29*down-.075*active,turn:.035*down-.23*check,
      nod:.087*windowAt(t,5.13,5.47,5.51,5.94),
      face:{blink:Math.max(blink,windowAt(t,3.84,3.95,3.99,4.12)),
        smile:.08+.35*windowAt(t,4.63,5.33,5.72,6.32),brow:.17*active+.21*check}};
  }
  if(id==="makeup"){
    const inspect=windowAt(t,.21,1.32,5.31,6.71);
    const near=windowAt(t,.94,1.98,3.67,4.47);
    const far=windowAt(t,4.14,4.88,5.29,5.98);
    const smile=windowAt(t,5.26,5.92,6.37,7.08);
    return {id,t,end,role,active,basin:true,gap:0,offset:0,flow:0,
      bow:.21*inspect,pitch:-.064*inspect+.082*near,turn:.18*near-.29*far,
      nod:.063*windowAt(t,5.87,6.12,6.17,6.52),
      face:{blink:Math.max(blink,windowAt(t,1.36,1.53,1.75,1.96),windowAt(t,4.2,4.31,4.35,4.48)),
        smile:.08+.49*smile,brow:.24*inspect+.22*far}};
  }
  if(id==="mirror"){
    const glance=windowAt(t,.06,.32,.49,1.03);
    const greet=windowAt(t,.76,1.71,2.89,3.74);
    const offer=windowAt(t,3.65,4.64,5.11,5.91);
    const nod=windowAt(t,6.02,6.31,6.34,6.78);
    return {id,t,end,role,active,basin:true,gap:0,offset:0,flow:0,
      bow:.035*active+.033*offer,pitch:.19*glance-.046*greet,
      turn:.11*glance-.046*greet+.057*offer,nod:.124*nod,
      face:{blink:Math.max(blink,windowAt(t,2.91,3.01,3.06,3.21),windowAt(t,6.21,6.31,6.37,6.51)),
        smile:.08+.43*greet+.26*offer+.51*windowAt(t,5.66,6.14,6.89,7.67),
        brow:.09+.39*greet+.23*offer}};
  }
  if(id==="rinse" || id==="facewash"){
    const wash=id==="facewash";
    const scoop=windowAt(t,.15,1.33,wash?5.68:3.73,wash?7.19:4.72);
    const lean=windowAt(t,5.27,6.24,6.79,7.99);
    const lift=windowAt(t,2.02,2.59,2.63,3.23);
    const sip=windowAt(t,2.61,3.26,wash?4.92:3.73,wash?5.71:4.44);
    const bow=(role?.255:.36)*scoop-(role?.07:.165)*lift+(role?.065:-.04)*sip;
    const flow=windowAt(t,1.37,1.54,1.91,2.03);
    if(wash){
      const shut=windowAt(t,2.88,3.18,5.02,5.47);
      return {id,t,end,role,active,basin:true,gap:0,offset:0,flow,bow,nod:0,
        pitch:.5*scoop+.24*sip,pool:windowAt(t,1.53,1.89,3.12,3.34),
        face:{blink:Math.max(blink,shut),smile:.08*(1-shut)+.24*windowAt(t,5.7,6.59,6.95,7.54),
          brow:.15*active*(1-shut)}};
    }
    const swish=windowAt(t,4.22,4.67,5.48,5.91);
    const pulse=Math.sin((t-4.4)*9)*swish;
    return {id,t,end,role,active,basin:true,gap:0,offset:0,
      flow,
      pool:windowAt(t,1.53,1.89,3.27,3.71),
      // Leading and trailing edges fall separately so the stream never
      // retracts back into the mouth when the release ends.
      leading:Math.min(1,Math.max(0,(t-6.26)/.327))**2,
      trailing:Math.min(1,Math.max(0,(t-6.46)/.327))**2,
      bow:bow+(role?.48:.43)*lean,
      pitch:.5*scoop+.24*sip-.068*swish+.95*lean,turn:.084*pulse,nod:.017*pulse,
      face:{blink:Math.max(blink,windowAt(t,3.32,3.49,3.61,3.84),windowAt(t,6.18,6.36,6.61,6.87)),
        smile:.08*(1-scoop)*(1-swish)+.24*windowAt(t,7.04,7.64,7.83,8.29),brow:.16*active+.09*pulse}};
  }
  if(id==="brush"){
    const brushing=windowAt(t,2.08,2.98,7.47,8.36);
    const grip=windowAt(t,1.11,1.4,9.31,9.61);
    return {id,t,end,role,active,flow,grip,brushing,basin:true,gap:0,offset:0,
      bow:(.235+.084*(1-role))*active*(1-brushing),
      pitch:.46*active*(1-brushing),nod:0,
      face:{blink:Math.max(blink,windowAt(t,5.03,5.11,5.15,5.32)),smile:.08+.16*brushing,brow:.18*active}};
  }
  return {id,t,end,role,active,flow,basin:true,gap:0,offset:0,
    bow:(.255+.105*(1-role))*active, pitch:.5*active, nod:.021*Math.sin(4*t)*active,
    face:{blink,smile:.09+.27*windowAt(t,end-1.44,end-.85,end-.68,end-.22),brow:.19*active}};
}

// One local fixture per preview. Release by token so an interrupted take
// cannot free a subsequent visitor's reservation.
export function basinStation() {
  let current;
  return {
    reserve(id,hero,available) {
      const item = basinTakes[id]?.mirror ? "mirror" : id==="brush" ? "brush" : id==="dry" ? "towel" : "tap";
      if (!Object.hasOwn(basinTakes,id) || current || !available.has("basin") || !available.has(item)) return null;
      const token = { hero, item, release() { if(current===token) current=null; } };
      current=token;
      return token;
    },
  };
}

// Coordinates are forward, up and right in the actor's frame. Local +Y
// follows the shaft through the closed fingers. +X points out of the bristles.
export const brushDock=[.317,1.046,.383,0,-.43,0];
export const brushLength=.132;
export function brushFrame([x,y,z,a,b,r]){
  const sa=Math.sin(a),ca=Math.cos(a),sb=Math.sin(b),cb=Math.cos(b),sr=Math.sin(r),cr=Math.cos(r);
  const along=[ca*cb,sa,-ca*sb];
  const normal=[sa*cb*sr-sb*cr,-ca*sr,-sa*sb*sr-cb*cr];
  const shaft=[-sa*cb*cr-sb*sr,ca*cr,sa*sb*cr-cb*sr];
  const bristles=normal.map((v,i)=>-.8*v-.6*along[i]);
  const center=[x,y,z].map((v,i)=>v+.039*along[i]+.035*normal[i]);
  const tip=center.map((v,i)=>v+brushLength*shaft[i]+.015*bristles[i]);
  return {center,shaft,bristles,tip};
}

export function toothbrush(p,rest,track){
  const {t,role,grip}=p;
  // Dock, lift straight out, then roll the handle toward the mouth.
  const elapsed=Math.min(t,10.72-t);
  const reach=[.195,1.064,.352,-.13,-.2,.08,.09,0];
  const curl=role?.81:.72;
  const dock=[...brushDock,.05+(curl-.05)*grip,0];
  const lifted=[.317,1.177,.383,0,-.43,0,curl,0];
  const turn=[.32,role?1.31:1.39,.245,.49,.64,.69,curl,0];
  const stroke=windowAt(t,3.1,3.6,7.01,7.56);
  const phase=2*Math.PI*(t-3.1);
  const roll=1.36+.079*Math.sin(phase*.54)*stroke;
  const angles=[.92,.89,roll];
  const delta=brushFrame([0,0,0,...angles]).tip;
  const lip=role?[.104,1.503,0]:[.145,1.602,0];
  lip[1]+=.004*stroke*Math.sin(phase*2.75);
  lip[2]+=stroke*(.012*Math.sin(phase*.53)+.007*Math.sin(phase*2.75));
  const contact=[...lip.map((v,i)=>v-delta[i]),...angles,curl,0];
  const hand=track(elapsed,[[.12,rest],[.72,reach],[1.11,dock],[1.41,dock],
    [1.93,lifted],[2.49,turn],[3.11,contact]]);
  const held=elapsed>=1.41;
  return {hand,held,...brushFrame(held?hand:brushDock)};
}

// Each target is a palm centre in the actor's frame. Lift before crossing
// the front lip in either direction. The towel stays on the counter.
export function basinHand(p,right,rest,track) {
  const {t,end,role}=p;
  const side=right?1:-1;
  const u=t-(right?0:.085);
  const clear=[.204,1.071,.207,-.065,.29,.3,.15,0];
  const above=[.337,1.072,.113,-.09,.43,.57,.09,0];
  if(p.id==="collar"){
    const h=role?1.36:1.46;
    const ready=[.231,h-.285,.264,-.2,.24,.09,.18,0];
    const lift=[.278,h-.109,.192,.61,.96,.12,.17,0];
    // Trace each garment outward with a slight lead from the right hand.
    const edge=role
      ? [.155,h-.008,.135,.27,1.71,.2,.27,0]
      : [right?.19:.196,h+.008,.12,.69,1.71,.2,.27,0];
    const smooth=role
      ? [.151,h-.042,.154,.56,1.65,.15,.26,0]
      : [right?.2:.206,h-.018,.139,.56,1.65,.15,.26,0];
    const away=[.263,h-.118,.201,.54,.96,.18,.17,0];
    return track(u,[[.51,rest],[1.08,ready],[1.61,lift],[2.19,edge],[2.48,edge],
      [3.42,smooth],[3.57,smooth],[4.16,away],[4.85,ready],[5.59,rest]]);
  }
  if(p.id==="makeup"){
    if(!right)return rest;
    const h=role?1.36:1.46;
    const ready=[.215,h-.26,.266,-.18,.13,.04,.17,0];
    const approach=[.302,h-.02,.165,.86,.42,-.58,.19,0];
    const pat=windowAt(t,2.68,2.97,3,3.33);
    const cheek=[role?.217:.26,h+(role?.068:.051)+.004*pat,.077+.012*pat,role?1.63:1.89,0,-.82,.13,0];
    return track(t,[[.92,rest],[1.63,ready],[2.16,approach],[2.6,cheek],
      [3.51,cheek],[4.14,approach],[4.79,ready],[5.62,rest]]);
  }
  if(p.id==="mirror"){
    const h=role?1.36:1.46;
    const ready=[.211,h-.296,.265,-.38,.13,.04,.17,0];
    const open=[.36,h-.17,.228,.09,.28,-.87,.12,0];
    if(!right)return track(t,[[3.26,rest],[4.05,ready],[4.77,open],[5.07,open],[5.84,ready],[6.63,rest]]);
    const sway=windowAt(t,1.44,1.81,2.41,2.91)*Math.sin((t-1.51)*9);
    const wave=[.285,h+.045,.312+.042*sway,1.32-.09*sway,-.13-.31*sway,1.28-.19*sway,.035,0];
    const self=[.237,h-.123,.112,.29,.73,-.21,.19,0];
    return track(t,[[.59,rest],[1.11,ready],[1.71,wave],[2.65,wave],
      [3.51,self],[3.83,self],[4.71,open],[5.06,open],[5.77,ready],[6.46,rest]]);
  }
  if(p.id==="rinse" || p.id==="facewash"){
    // Keep palms joined through the scoop. Pull back below the nozzle before lifting.
    // Allow for the measured pinky span of each fitted hand.
    const span=role?.063:.069;
    const fill=[spout-.017,1.037,span,.04,.055,-1.15,.28,0];
    const lift=[.233,1.09,span+.003,.055,.15,-1.21,.37,0];
    if(p.id==="facewash"){
      // Keep the scoop together until the eyes close. Sweep up and out
      // along each cheek, then peel away before lowering the wrists.
      const x=role?.303:.347,y=role?1.397:1.494;
      const stroke=windowAt(t,3.32,3.71,4.51,4.94);
      const phase=(t-3.32)*Math.PI*3.1+(right?0:.34);
      const slide=stroke*(.5-.5*Math.cos(phase));
      const cheek=[x,y+.023*slide,.074+.014*slide,.87+.11*slide,
        .04-.03*slide,-1.04+.21*slide,.12,0];
      const release=[x+.013,y-.064,.141,.8,.12,-.53,.12,0];
      const drip=[.348,1.027,.142,-.34,.08,.45,.13,0];
      return track(t,[[.12,rest],[.8,clear],[1.36,fill],[2.04,fill],[2.61,lift],
        [3.31,cheek],[4.94,cheek],[5.34,release],[6,drip],[6.33,drip],[6.93,clear],[7.49,rest]]);
    }
    const sip=[role?.302:.336,role?1.359:1.457,span-.004,.76,.13,-1.34,.28,0];
    const lower=[.26,1.115,.138,.01,.23,-.46,.17,0];
    const wait=[.21,1.012,.221,-.43,.26,.06,.13,0];
    const brace=[.308,.974,.217,-.24,.22,.87,.16,0];
    return track(t,[[.12,rest],[.8,clear],[1.36,fill],[2.04,fill],[2.61,lift],
      [3.29,sip],[3.73,sip],[4.48,lower],[5.21,wait],[6.18,brace],[6.85,brace],
      [7.58,wait],[8.3,rest]]);
  }
  if(p.id==="dry"){
    const phase=(u-1.81)*Math.PI*2;
    const press=windowAt(u,1.26,1.82,3.9,4.46);
    const lift=.036*(1-Math.cos(phase))*.5;
    const blot=[.365+.022*Math.sin(phase)*press,towelTop+.025+lift,.104,.058,.16,1.54,0,0];
    return track(u,[[.13,rest],[.8,clear],[1.26,above],[1.8,blot],[3.9,blot],[4.46,above],[4.98,clear],[5.55,rest]]);
  }
  const wave=Math.sin((t-2.4)*9.8);
  const rinse=Math.sin(t*5.2);
  const wet=[spout+side*.015*rinse,1.034+.022*(1-role)+.012*side*rinse,.041,-.09,.17,.38+.28*side*rinse,.11,0];
  const scrub=[.36+side*.036*wave,1.057+.015*side*Math.cos((t-2.4)*9.8),.022,-.09,.045,.02,.02,0];
  const drip=[.362,1.025,.085,-.38,.39,.26,.17,0];
  return track(u,[[.13,rest],[.78,clear],[1.47,wet],[2.05,wet],[2.76,scrub],[4.65,scrub],
    [5.34,wet],[6.52,wet],[7.02,drip],[end-.92,clear],[end-.25,rest]]);
}
