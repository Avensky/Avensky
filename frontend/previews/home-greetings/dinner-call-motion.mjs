const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
export const dinnerGap=.74;
export const dinnerTableZ=1.88;
export const dinnerHeroes=["Dorian","Vesper"];

export function dinnerCallTake(places=2,host=0,reply="accept"){
  if(![2,4,6].includes(places)||![0,1].includes(host)||!["accept","decline"].includes(reply))throw RangeError("Unknown dinner call");
  return {title:"Call everyone to eat",places,host,reply,duration:6.9,
    cues:[[1.36,"Get attention"],[2.55,"Indicate the table"],[4.21,reply==="accept"?"Guest accepts":"Guest declines"],[5.75,"Acknowledge"],[6.9,"Rest"]]};
}
export function dinnerCallPose(time,role,take=dinnerCallTake()){
  const t=Math.max(0,Math.min(take.duration,time));
  const host=take.host===role,accept=take.reply==="accept";
  const invitation=hold(t,.25,.84,2.7,3.24);
  const indicate=hold(t,1.35,2.2,2.7,3.25);
  const answer=hold(t,3.05,3.55,4.1,4.66);
  const acknowledgment=hold(t,4.2,4.75,4.98,5.5);
  const side=role?1:-1;
  return {id:"dinnerCall",role,t,end:take.duration,host,accept,active:host?invitation:answer,
    gap:dinnerGap,start:dinnerGap,offset:0,feet:[[0,0,0],[0,0,0]],
    bow:host?.035*invitation:.024*answer,
    pitch:(role?-.125:.125)*(1-.15*indicate),
    turn:side*(host?.40*indicate:.28*hold(t,1.65,2.35,2.9,3.4))
      +(!host&&!accept?.19*answer*Math.sin((t-3.05)*8.2):0),
    nod:host?.11*acknowledgment:accept?.19*hold(t,3.08,3.48,3.68,4.14):-.025*answer,
    face:{smile:.07+(host?.36*invitation+.20*acknowledgment:accept?.37*answer:.08*answer),
      brow:host?.22*invitation:.14*answer,
      blink:hold(t,.12+role*.35,.22+role*.35,.26+role*.35,.39+role*.35)+hold(t,4.5-role*.21,4.6-role*.21,4.65-role*.21,4.78-role*.21)}};
}
// The hand on the table side opens in the host's own space. The guest
// nods on acceptance or makes a small palm-out decline without contact.
export function dinnerCallHand(p,right,rest,track,h){
  const tableSide=right===(p.role===0);
  if(p.host&&tableSide){
    const clear=[.19,h-.32,.32,-.54,.04,.13,.18,0];
    const greet=[.245,h+.02,.34,1.09,-.12,.72,.055,0];
    const turn=[.32,h-.16,.40,.24,-.36,-.52,.07,0];
    const show=[.245,h-.22,.475,-.04,-.75,-.95,.065,0];
    return track(p.t,[[.20,rest],[.67,clear],[1.24,greet],[1.48,greet],[1.94,turn],[2.50,show],[2.76,show],[3.20,clear],[3.88,rest]]);
  }
  if(!p.host&&!p.accept&&!tableSide){
    const clear=[.19,h-.32,.32,-.50,.04,.13,.18,0];
    const reply=[.255,h-.045,.32,.80,-.08,.94,.075,0];
    return track(p.t,[[2.94,rest],[3.31,clear],[3.7,reply],[4.17,reply],[4.62,clear],[5.16,rest]]);
  }
  return rest;
}
