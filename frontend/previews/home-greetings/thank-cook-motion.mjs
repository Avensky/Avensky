// A seated thank-you is not a food transfer or a handshake. The diner
// acknowledges the cook; the second actor can reply or politely disengage.
const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
export const thankCookHeroes=["Dorian","Vesper"];
export function thankCookTake(sender=0,reply="accept"){
  if(![0,1].includes(sender)||!["accept","decline"].includes(reply))throw RangeError("Unknown thank-you exchange");
  return {title:"Thank the cook",sender,reply,duration:5.4,cues:[[.25,"Thank the cook"],[2.16,reply==="accept"?"You're welcome":"Respect decline"],[3.68,"Return"],[5.4,"Rest"]]};
}
export function thankCookState(time,take=thankCookTake()){
  const t=Math.max(0,Math.min(take.duration,time)),cook=1-take.sender,accept=take.reply==="accept";
  const people=thankCookHeroes.map((hero,role)=>{
    const diner=role===take.sender,gesture=diner?hold(t,.20,.83,1.32,2.12):hold(t,1.92,2.62,3.04,3.82);
    const nod=diner?hold(t,.78,1.08,1.30,1.60)+hold(t,3.50,3.72,3.88,4.15)
      :hold(t,2.05,2.43,2.67,3.05);
    const warm=diner?hold(t,.36,.85,1.63,2.25):accept?hold(t,1.64,2.45,3.23,4.18):hold(t,1.85,2.42,2.83,3.55);
    return {hero,role,diner,gesture,nod,warm};
  });
  return {t,cook,accept,people,label:t<2.16?"Thank the cook":t<3.68?(accept?"You're welcome":"Respect decline"):t<4.45?"Return":"Rest"};
}
export function thankCookPose(p,time,take){
  const state=thankCookState(time,take),q=state.people[p.role],t=state.t;
  return {...p,id:"thankCook",thankCook:state,t,feet:[[-.13,0,0],[-.13,0,0]],cup:null,grip:0,reach:0,
    active:q.gesture,bow:.055+(q.diner?.063:.025)*q.gesture,pitch:(p.role?-.105:.09)+.045*q.gesture,nod:.16*q.nod,
    turn:!q.diner&&!state.accept?.15*q.gesture*Math.sin(t*7):0,
    face:{smile:.065+(q.diner?.28:state.accept?.35:.075)*q.warm,brow:.20*q.warm,
      blink:hold(t,.28+.24*p.role,.38+.24*p.role,.44+.24*p.role,.55+.24*p.role)+hold(t,3.92+.18*p.role,4.02+.18*p.role,4.08+.18*p.role,4.18+.18*p.role)}};
}
export function thankCookHand(p,right,lap,track){
  if(!right)return lap;
  const q=p.thankCook.people[p.role],t=p.t;
  // Keep the wrist outside the corset/shirt on the way up AND down.
  // Unlike serving motions, these open hands never acquire a prop.
  const outside=[.22,.888,.355,-.08,.22,1.04,.075,0],
    clear=[.28,1.018,.32,.12,.20,.53,.075,0],
    thanks=[.27,1.075,.29,.22,.32,-.77,.09,0],
    welcome=[.31,1.018,.265,.22,.24,-.66,.07,0],
    decline=[.25,.994,.29,.65,.16,.94,.06,0];
  return q.diner?track(t,[[.15,lap],[.40,outside],[.69,clear],[.92,thanks],[1.20,thanks],[1.48,clear],[1.84,outside],[2.12,lap]]):
    track(t,[[1.85,lap],[2.12,outside],[2.40,clear],[2.65,p.thankCook.accept?welcome:decline],[2.98,p.thankCook.accept?welcome:decline],[3.30,clear],[3.55,outside],[3.82,lap]]);
}
