// One last roll, freely offered. The recipient uses the existing fitted
// portion grasp after consent; the giver never touches the food or plate.
import {portionTake,portionState,portionPose} from "./portion-motion.mjs";
const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
export const lastPieceHeroes=["Dorian","Vesper"],lastPieceStart=2.60;
const portion=portionTake("roll");
export function lastPieceTake(sender=0,reply="accept"){
  if(![0,1].includes(sender)||!["accept","decline"].includes(reply))throw RangeError("Unknown last-piece offer");
  return {title:"Offer last piece",sender,reply,duration:reply==="accept"?10:4.6,
    cues:reply==="accept"?[[.2,"Offer last roll"],[1.68,"Accept"],[3.75,"Grip"],[4.87,"Lift"],[6.84,"Set on personal plate"],[7.44,"Release"],[10,"Rest"]]:
      [[.2,"Offer last roll"],[1.68,"Decline"],[3.16,"Acknowledge"],[4.6,"Rest"]]};
}
export function lastPieceState(time,take=lastPieceTake()){
  const t=Math.max(0,Math.min(time,take.duration)),receiver=1-take.sender,accept=take.reply==="accept";
  const taking=accept&&t>=lastPieceStart,food=portionState(taking?t-lastPieceStart:0,portion);
  const owner=food.owner==="right"?lastPieceHeroes[receiver]+":right":food.owner==="personal plate"?lastPieceHeroes[receiver]+":plate":"serving dish";
  return {t,accept,receiver,taking,food,owner,count:1,worldCenter:food.center.map((v,i)=>i===1?v:v*(receiver?1:-1)),
    label:!accept?t<1.4?"Offer last roll":t<3.16?"Decline":t<4.3?"Acknowledge":"Rest":t<1.4?"Offer last roll":t<lastPieceStart?"Accept":t<9.4?food.label:"Rest"};
}
export function lastPiecePose(p,time,take){
  const q=lastPieceState(time,take),t=q.t,giver=p.role===take.sender;
  const feet=[[-.13,0,0],[-.13,0,0]];
  if(!giver&&q.taking){
    const motion=portionPose(p,q.food.t,portion);
    return {...motion,id:"lastPiece",lastPiece:q,feet};
  }
  const gesture=giver?hold(t,.15,.68,1.18,1.93):!q.accept?hold(t,1.32,1.86,2.27,3.16):0;
  const nod=giver?hold(t,q.accept?1.94:3.18,q.accept?2.18:3.45,q.accept?2.30:3.63,q.accept?2.59:4.15):
    q.accept?hold(t,1.38,1.77,1.98,2.40):0;
  return {...p,id:"lastPiece",lastPiece:q,t,feet,cup:null,grip:0,reach:0,active:gesture,
    bow:.055+.035*gesture,pitch:(p.role?-.105:.09)+.025*gesture,nod:.13*nod,
    turn:!giver&&!q.accept?.12*gesture*Math.sin(t*9):0,
    face:{smile:.075+.16*gesture+.19*nod,brow:.16*gesture,blink:hold(t,.24+.20*p.role,.34+.20*p.role,.40+.20*p.role,.54+.20*p.role)}};
}
export function lastPieceHand(p,right,lap,track){
  if(!right)return lap;
  const t=p.t,giver=p.role!==p.lastPiece.receiver;
  const outside=[.22,.888,.355,-.08,.22,1.04,.075,0],clear=[.30,.99,.31,.12,.20,.53,.075,0];
  // A relaxed open palm invites the other diner rather than pushing
  // a dish toward them. A declining recipient lifts a polite palm.
  const invite=[.30,1.005,.265,.22,.24,-.88,.08,0],decline=[.25,.994,.29,.65,.16,.94,.06,0];
  return giver?track(t,[[.05,lap],[.37,outside],[.65,clear],[.88,invite],[1.24,invite],[1.52,clear],[1.78,outside],[2.05,lap]]):
    !p.lastPiece.accept?track(t,[[1.12,lap],[1.50,outside],[1.78,clear],[2.05,decline],[2.28,decline],[2.60,clear],[2.90,outside],[3.25,lap]]):lap;
}
