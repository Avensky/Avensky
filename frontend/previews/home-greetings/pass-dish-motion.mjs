// A supported handoff across the two-seat table. Both actors face one
// another. The dish stays level and is never detached from the tabletop.
const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
export const dishRadius=.118,dishTop=.835,dishStart=.181;
export const dishHeroes=["Dorian","Vesper"];
export function passDishTake(sender=0,reply="accept"){
  if(![0,1].includes(sender)||!["accept","decline"].includes(reply))throw RangeError("Unknown dish handoff");
  return {title:"Pass a dish",sender,reply,duration:reply==="accept"?8.8:4.5,
    cues:reply==="accept"?[[1.2,"Offer"],[1.9,"Accept"],[3.15,"Grip"],[4.3,"Meet at the center"],[4.66,"Transfer ownership"],[6.35,"Settle dish"],[6.82,"Release"],[8.8,"Rest"]]:
      [[1.2,"Offer"],[1.9,"Decline"],[3.2,"Acknowledge"],[4.5,"Rest"]]};
}
export function passDishState(time,take=passDishTake()){
  const t=Math.max(0,Math.min(time,take.duration)),accept=take.reply==="accept",side=take.sender?1:-1;
  const send=accept?rise(t,3.25,4.30):0,receive=accept?rise(t,4.95,6.35):0;
  const grips=accept?[hold(t,2.85,3.15,4.70,4.96),hold(t,4.08,4.37,6.49,6.82)]:[0,0];
  const owner=accept&&t>=4.66?1-take.sender:take.sender;
  return {t,accept,send,receive,grips,owner,x:side*dishStart*(1-send-receive),z:0,
    label:t<1.2?"Offer":!accept?t<2.6?"Decline":"Rest":t<2.85?"Accept":t<3.25?"Grip":t<4.3?"Slide":t<4.66?"Receive":t<4.95?"Release sender":t<6.35?"Slide to place":t<6.82?"Release":"Return"};
}
export function passDishPose(p,time,take){
  const q=passDishState(time,take),t=q.t,sender=p.role===take.sender;
  const offer=hold(t,.12,.67,1.18,1.52),answer=hold(t,1.26,1.68,2.03,2.45);
  const active=q.accept?(sender?hold(t,1.9,2.88,4.98,6.65):hold(t,3.25,4.12,6.82,8.40)):0;
  const center=sender?hold(t,3.25,4.12,4.92,5.54):hold(t,3.45,4.11,5.04,6.35);
  const bow=.055+(.21+.23*center)*active;
  // Keep shoes behind the pedestal footprint rather than extending
  // both sets of toes toward the center of the small table.
  const feet=[[-.13,0,0],[-.13,0,0]];
  return {...p,id:"dishPass",t,passDish:q,sender,active,grip:q.grips[sender?0:1],cup:null,feet,
    offer,answer,bow,pitch:(p.role?-.105:.09)+.42*active,
    nod:!sender&&q.accept?.16*answer:sender?.075*hold(t,1.94,2.24,2.34,2.6):0,
    turn:!sender&&!q.accept?.15*answer*Math.sin(t*10):0,
    face:{smile:.085+(sender?.16*offer:q.accept?.2*answer:.1*answer)+.15*hold(t,q.accept?6.4:2.4,q.accept?6.7:2.8,q.accept?7.5:3.15,q.accept?8.6:4.3),
      brow:.15*(sender?offer:answer),blink:hold(t,.23+.25*p.role,.33+.25*p.role,.37+.25*p.role,.5+.25*p.role)+hold(t,2.9,3.01,3.05,3.18)}};
}
export function passDishHand(p,right,lap,track,mix){
  const {t,passDish:q,sender,role}=p;
  if(!right){
    // Keep Dorian's free hand outside the fitted shirt until the
    // chest has settled, rather than returning as the bow unwinds.
    const outside=q.accept&&!role?(sender?hold(t,1.70,2.55,6.48,7.36):hold(t,3.05,3.95,8.03,8.75)):p.active;
    return mix(lap,[.255,lap[1]+.024,role?.29:.32,-.68,.42,1.34,.05,0],outside);
  }
  const approach=[.22,.888,.355,-.08,.22,1.04,.075,0],clear=[.305,.987,.31,.12,.20,.53,.075,0];
  if(!q.accept||sender&&t<1.9||!sender&&t<3.25){
    const gesture=sender?[.30,1.005,.265,.22,.24,-.88,.08,0]:[.25,.994,.29,.65,.16,.94,.06,0];
    if(sender)return track(t,[[.05,lap],[.37,approach],[.82,gesture],[1.12,gesture],[1.53,approach],[1.9,lap]]);
    if(q.accept)return lap;
    return track(t,[[1.14,lap],[1.49,approach],[1.99,gesture],[2.18,gesture],[2.57,approach],[3.16,lap]]);

  }
  const grip=q.grips[sender?0:1],loose=1-grip,sign=role?-1:1;
  // Palms guide opposing near quadrants of the rim, with the fingers
  // facing inward. Release upward and out before moving back.
  const [dx,dy,dz,pitch,yaw,roll,curl]=role
    ?[-.091575,.0453,.097569,.191865,1.03343,1.175287,.856524]
    :[-.09099,.046693,.110655,.07828,1.027318,1.456996,.856621];
  const contact=[p.gap+q.x*sign+dx-.024*loose,dishTop+dy+.047*loose,dz+.038*loose,
    pitch,yaw,roll-.12*loose,.17+(curl-.17)*grip,0];
  return sender?track(t,[[1.90,lap],[2.16,approach],[2.56,clear],[2.85,contact],[4.96,contact],[5.48,clear],[5.98,approach],[6.68,lap]])
    :track(t,[[3.25,lap],[3.51,approach],[3.83,clear],[4.08,contact],[6.82,contact],[7.32,clear],[7.83,approach],[8.48,lap]]);
}
