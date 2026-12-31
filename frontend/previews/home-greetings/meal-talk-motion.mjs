// A short meal conversation: each person speaks only while their food
// is parked. The fitted bite path is shared, not retimed or mirrored by UI.
import {biteTake,biteState,bitePose,biteHand} from "./bite-motion.mjs";
const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
export const mealHeroes=["Dorian","Vesper"];
export const mealFoods=["roll","fruit"];
const firstBite=2.25,secondBite=10.60;
export function mealTalkTake(lead=0,reply="accept"){
  if(![0,1].includes(lead)||!["accept","decline"].includes(reply))throw RangeError("Unknown meal conversation");
  return {title:"Talk while eating",lead,reply,duration:reply==="accept"?19:4.6,
    cues:reply==="accept"?[[.3,"Start conversation"],[1.5,"Acknowledge"],[firstBite,"First bite"],
      [6.12,"Listen and chew"],[secondBite,"Second bite"],[14.48,"Answer"],[19,"Rest"]]:
      [[.3,"Start conversation"],[1.8,"Decline"],[3.0,"Acknowledge"],[4.6,"Rest"]]};
}
export function mealTalkState(time,take=mealTalkTake()){
  const t=Math.max(0,Math.min(time,take.duration)),accept=take.reply==="accept";
  const people=mealHeroes.map((hero,role)=>{
    const lead=role===take.lead,offset=lead?firstBite:secondBite;
    const foodTake=biteTake(mealFoods[role]),eating=accept&&t>=offset&&t<=offset+foodTake.duration;
    const food=biteState(accept?t-offset:0,role,foodTake);
    const speakWindows=lead?(accept?[[.06,.42,1.18,1.78],[14.48,14.90,15.86,16.44]]:[[.06,.42,1.18,1.78]]):
      (accept?[[6.12,6.56,7.56,8.20]]:[[1.79,2.14,2.70,3.32]]);
    const speaking=speakWindows.reduce((sum,w)=>sum+hold(t,...w),0);
    // All gesture windows, including the recovery to lap, precede any
    // subsequent reach. The listener never nods during fitted lip contact.
    const gestureWindows=lead?(accept?[[.04,2.08],[14.34,16.85]]:[[.04,2.08]]):
      (accept?[[6.01,8.62]]:[[1.66,3.79]]);
    const gesture=gestureWindows.find(([a,b])=>t>=a&&t<=b);
    const nod=lead&&!accept?hold(t,3.3,3.56,3.70,4.1):
      !lead&&accept?hold(t,1.38,1.62,1.74,2.06):0;
    return {hero,role,food,foodTake,eating,speaking,gesture,nod,declining:!accept&&!lead};
  });
  return {t,accept,people,speaker:people.find(p=>p.speaking>0)?.role??null,
    label:!accept?t<1.78?"Offer conversation":t<3.32?"Decline":t<4.18?"Acknowledge":"Rest":t<firstBite?"Start conversation":t<6.12?"First bite":t<10.60?"Listen and chew":t<14.48?"Second bite":t<18.6?"Answer and chew":"Rest"};
}
export function mealTalkPose(p,time,take){
  const state=mealTalkState(time,take),q=state.people[p.role],t=state.t;
  const base=bitePose(p,q.eating?q.food.t:0,q.foodTake);
  if(q.eating)return {...base,id:"mealTalk",mealTalk:q,t};
  return {...base,id:"mealTalk",mealTalk:q,bite:null,t,active:q.speaking,
    bow:.055+.035*q.speaking,pitch:(p.role?-.105:.09)+.025*q.speaking,
    nod:.12*q.nod,turn:q.declining?.075*q.speaking*Math.sin(t*8):0,
    face:{smile:.075+(q.declining?.04:.14)*q.speaking+.11*q.nod,
      brow:.14*q.speaking,blink:hold(t,.22+.24*p.role,.32+.24*p.role,.38+.24*p.role,.52+.24*p.role)+
        hold(t,3.12+.20*p.role,3.22+.20*p.role,3.28+.20*p.role,3.42+.20*p.role)}};
}
export function mealTalkHand(p,right,lap,track,mix){
  if(p.mealTalk.eating)return biteHand(p,right,lap,track,mix);
  if(!right||!p.mealTalk.gesture)return lap;
  const [a,b]=p.mealTalk.gesture,d=b-a,t=(p.t-a)/d;
  const outside=[.22,.888,.355,-.08,.22,1.04,.075,0];
  const clear=[.30,.99,.31,.12,.20,.53,.075,0];
  const palm=p.mealTalk.declining?[.25,.994,.29,.65,.16,.94,.06,0]:
    [.30,1.005,.265,.22,.24,-.88,.08,0];
  const beat=p.mealTalk.declining?palm:[.325,1.024,.28,.27,.29,-.72,.09,0];
  return track(t,[[0,lap],[.16,outside],[.32,clear],[.45,palm],[.56,beat],[.64,palm],
    [.76,clear],[.89,outside],[1,lap]]);
}
