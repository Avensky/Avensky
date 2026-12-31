// One used plate from a collection station to a drainboard beside the sink.
// Local +X faces the counter, +Z is the actor's right. Walking is authored
// in room coordinates: one foot stays down throughout each lateral step.
const rise=(t,a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
export const carryGeometry={top:.837209,pickupX:.43,travel:.60,radius:.104,
  front:.265,back:.88,halfWidth:.30,sinkOffset:.99};
export function carryDishesTake(side=1){
  if(side!==1&&side!==-1)throw RangeError("Unknown sink side");
  return {title:"Carry dishes to sink",solo:true,side,duration:9.8,
    cues:[[1.48,"Grip plate"],[2.35,"Lift"],[3.5,"Step toward sink"],[5.65,"Reach sink"],
      [6.90,"Set on drainboard"],[7.48,"Release"],[9.8,"Rest"]]};
}
const step=(t,a,b,from,to)=>{
  const k=rise(t,a,b);
  return [from+(to-from)*k,.055*4*k*(1-k)];
};
export function carryDishesState(time,take=carryDishesTake()){
  const {side,duration}=take,t=Math.max(0,Math.min(time,duration)),g=carryGeometry;
  const steps=[[2.62,3.34,3.40,4.06],[4.14,4.86,4.94,5.60]];
  const a=steps.map(([a,b])=>step(t,a,b,0,g.travel/2));
  const b=steps.map(([, ,a,b])=>step(t,a,b,0,g.travel/2));
  const sum=v=>[v[0][0]+v[1][0],v[0][1]+v[1][1]];
  const lead=sum(a),follow=sum(b);
  const offset=side*(lead[0]+follow[0])/2;
  const feet=(side===1?[lead,follow]:[follow,lead]).map(([z,y])=>[0,y,side*z]);
  const lift=hold(t,1.63,2.35,5.75,6.90);
  const grip=right=>hold(t,right?1.18:1.06,right?1.48:1.38,right?7.08:7.04,right?7.48:7.43);
  const plate={x:g.pickupX-.055*lift,y:g.top+.118*lift,z:offset};
  return {t,offset,feet,lift,plate,left:{grip:grip(false)},right:{grip:grip(true)},count:1,
    owner:t<1.63?"collection station":t<6.9?"both hands":"sink drainboard",
    label:t<1.06?"Reach":t<1.63?"Grip":t<2.35?"Lift":t<5.6?"Carry toward sink":t<6.9?"Lower":t<7.48?"Release":t<9.5?"Return":"At sink"};
}
export function carryDishesPose(time,role,take=carryDishesTake()){
  const q=carryDishesState(time,take),{t,lift}=q;
  const active=hold(t,.08,1.20,7.55,9.45);
  return {id:"carryDishes",t,role,end:take.duration,carryDishes:q,active,offset:q.offset,start:0,feet:q.feet,
    gap:(role?-.022:-.032)*active,
    squat:(role?.075:.119)*active-(role?.05:.07)*lift,
    bow:.29*active-.18*lift,pitch:.67*active-.29*lift,turn:take.side*.27*hold(t,2.28,2.75,5.25,5.9),
    nod:.055*hold(t,6.9,7.16,7.36,7.8),
    face:{smile:.06+.12*hold(t,6.9,7.48,8.3,9.5),brow:.12*active,
      blink:hold(t,.30,.40,.45,.59)+hold(t,5.72,5.82,5.88,6.02)}};
}
export function carryDishesHand(p,right,rest,track){
  const q=p.carryDishes,{plate,t}=q,loose=1-q[right?"right":"left"].grip;
  // Room-space plate position is converted into the translated actor's
  // facing frame; both grips stay on its sides while the feet move.
  const contact=[plate.x+p.gap-.057+(p.role?.006:0)-.026*loose,
    plate.y+.0905+(p.role?.016:0)+.040*loose+.006*Math.sqrt(loose),
    .140+(p.role?.004:0)+.030*loose+.018*Math.sqrt(loose),
    -.20+(p.role?.12:0),.67,1.38-.23*loose,.16+.37*(1-loose),0];
  // Vesper's fitted fingers oppose the thumb at the rim rather than
  // hovering above the plate. Only interpolate this correction as the
  // grip closes; open hands retain their generous withdrawal clearance.
  if(p.role){
    const fit=[.013696,-.006841,.012394,.034011,.111175,.009293,-.046801];
    for(let i=0;i<fit.length;i++)contact[i]+=fit[i]*(1-loose);
  }
  const approach=[.235,1.075,.36,-.43,-.08,.13,.15,0];
  return right?track(t,[[.15,rest],[.67,approach],[1.18,contact],[7.48,contact],[8.10,approach],[9.33,rest]])
    :track(t,[[0,rest],[.58,approach],[1.06,contact],[7.43,contact],[8.02,approach],[9.40,rest]]);
}
