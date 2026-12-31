// Each diner raises their own upright glass. No clink, transfer or sip,
// and a declining partner keeps their glass parked throughout the gesture.
const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
export const glassHeroes=["Dorian","Vesper"];
export const glassRadius=.042,glassHeight=.092,glassFill=.64;
export const glassHome=role=>[role?.164:-.164,.843,role?-.142:.142,0];
export function raiseGlassTake(lead=0,reply="accept"){
  if(![0,1].includes(lead)||!["accept","decline"].includes(reply))throw RangeError("Unknown glass invitation");
  return {title:"Raise a glass",lead,reply,duration:8.2,cues:[[.12,"Invite"],[1.31,"Lift own glass"],[2.75,reply==="accept"?"Raise together":"Respect decline"],[4.55,"Lower"],[6.35,"Release"],[8.2,"Rest"]]};
}
export function raiseGlassState(time,take=raiseGlassTake()){
  const t=Math.max(0,Math.min(take.duration,time));
  const people=glassHeroes.map((hero,role)=>{
    const leader=role===take.lead,raising=leader||take.reply==="accept",s=t-(leader?0:.35);
    const reach=raising?hold(s,.12,.94,6.38,7.38):0;
    const grip=raising?hold(s,.94,1.22,6.09,6.38):0;
    const lift=raising?hold(s,1.31,2.34,4.45,6):0;
    const home=glassHome(role),sign=role?-1:1,raised=[-.258*sign,1.084-.042*role,.11*sign,0];
    const center=home.map((v,i)=>v+(raised[i]-v)*lift);
    center[1]+=.04*4*lift*(1-lift);
    const owner=raising&&s>=1.31&&s<6?hero:"table";
    const greeting=leader?hold(t,.06,.46,.81,1.31):hold(t,1.18,1.56,1.84,2.22);
    const nod=raising?hold(s,2.86,3.22,3.36,3.82):0;
    const look=raising?hold(s,.14,.85,1.54,2.45)+hold(s,4.78,5.83,6.11,7.03):0;
    return {hero,role,s,raising,reach,grip,lift,center,owner,fill:glassFill,greeting,nod,look};
  });
  return {t,people,label:t<.94?"Invite":t<1.31?"Grip":t<2.75?"Lift own glass":t<4.45?(take.reply==="accept"?"Raise together":"Respect decline"):t<6.35?"Lower to own coaster":t<7.73?"Release and return":"Rest"};
}
export function raiseGlassPose(p,time,take){
  const state=raiseGlassState(time,take),q=state.people[p.role],t=state.t;
  return {...p,id:"raiseGlass",glassRaise:q,t,cup:q.center,grip:q.grip,reach:q.reach,active:q.reach,
    feet:[[-.13,0,0],[-.13,0,0]],bow:.055+.195*q.reach-.12*(q.raising?hold(q.s,1.45,2.17,4.45,5.35):0),
    pitch:(p.role?-.105:.09)+.47*q.look,nod:.127*q.nod,
    turn:!q.raising?.11*q.greeting*Math.sin(t*9):0,
    face:{smile:.10+.32*q.nod+.12*q.greeting,brow:.25*q.greeting,
      blink:hold(t,.68+.17*p.role,.78+.17*p.role,.84+.17*p.role,.94+.17*p.role)}};
}
