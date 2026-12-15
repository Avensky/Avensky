export const basinTakes = {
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
      const item = id==="wash" ? "tap" : "towel";
      if (!Object.hasOwn(basinTakes,id) || current || !available.has("basin") || !available.has(item)) return null;
      const token = { hero, item, release() { if(current===token) current=null; } };
      current=token;
      return token;
    },
  };
}

// Each target is a palm centre in the actor's frame. Lift before crossing
// the front lip in either direction. The towel stays on the counter.
export function basinHand(p,right,rest,track) {
  const {t,end,role}=p;
  const side=right?1:-1;
  const u=t-(right?0:.085);
  const clear=[.204,1.071,.207,-.065,.29,.3,.15,0];
  const above=[.337,1.072,.113,-.09,.43,.57,.09,0];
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
