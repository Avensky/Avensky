// Clear one used plate or add it to a stable stack before the separate sink trip.
// Table coordinates are in the selected hero's facing frame.
const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
export const clearTableTop=.79,dirtyPlateRadius=.104,collectionTray={width:.32,depth:.32,base:.011,lip:.018};
export const plateStackPitch=.028;
export function stackPlatesTake(side=1){
  return {...clearTableTake(side),title:"Stack plates",stack:2,
    cues:[[1.5,"Grip used plate"],[2.36,"Lift"],[3.40,"Align above stack"],[4.59,"Settle on stack"],[5.24,"Release"],[7.8,"Rest"]]};
}
export function clearTableTake(side=1){
  if(![-1,1].includes(side))throw RangeError("Unknown collection side");
  return {title:"Clear the table",solo:true,side,duration:7.8,
    cues:[[1.5,"Grip used plate"],[2.36,"Lift"],[3.68,"Move to tray"],[4.59,"Set down"],[5.24,"Release"],[7.8,"Rest"]]};
}
export function clearTableState(time,take=clearTableTake()){
  const t=Math.max(0,Math.min(take.duration,time)),side=take.side;
  const stack=take.stack===2?2:0, height=collectionTray.base+stack*plateStackPitch;
  const lift=hold(t,1.66,2.36,stack?3.93:3.68,4.59),carry=rise(t,2.36,stack?3.40:3.68);
  const plate={x:.47,y:clearTableTop+.119*lift+height*carry,z:side*(-.17+.34*carry)};
  const grip=right=>hold(t,right?1.21:1.09,right?1.50:1.40,right?4.89:4.80,right?5.24:5.17);
  return {t,lift,carry,plate,left:{grip:grip(false)},right:{grip:grip(true)},count:1+stack,stack,stackCount:stack+(t>=4.59?1:0),
    owner:t<1.66?"place":t<4.59?"both hands":stack?"plate stack":"collection tray",
    label:t<1.09?"Reach":t<1.66?"Grip":t<2.36?"Lift":t<(stack?3.40:3.68)?"Carry":t<(stack?3.93:3.68)?"Align":t<4.59?"Lower":t<5.24?"Release":t<7.5?"Return":stack?"Stacked":"Cleared"};
}
export function clearTablePose(time,role,take=clearTableTake()){
  const q=clearTableState(time,take),{t,lift}=q;
  const active=hold(t,.08,1.15,5.42,7.13),low=active-.71*lift-.32*q.stack/2*q.carry*active;
  return {id:take.stack===2?"stackPlates":"clearTable",t,role,end:take.duration,setting:q,active,offset:.83*q.plate.z*active,start:0,
    feet:[[0,0,0],[0,0,0]],gap:(role?-.024:-.035)*active,
    squat:(role?.122:.155)*low+.018*active+(role?0:.060)*lift,
    bow:.36*active-.10*lift,pitch:.78*active-.18*lift,
    turn:.19*take.side*(2*q.carry-1)*active,nod:.06*hold(t,4.59,5.03,5.35,5.78),
    face:{smile:.06+.12*hold(t,4.59,5.18,6.23,7.5),brow:.13*hold(t,1.15,1.52,4.2,5.17),
      blink:hold(t,.29,.39,.43,.56)+hold(t,5.33,5.43,5.48,5.63)}};
}
export function clearTableHand(p,right,rest,track){
  const q=p.setting,side=right?1:-1,loose=1-q[right?"right":"left"].grip,{plate,t}=q;
  // Both hands follow the single plate; open upward and outward before
  // retreating so the ceramic rim and tray lip cannot snag the fingers.
  const contact=[plate.x-.057-.026*loose,plate.y+(q.stack?.089:.086)+(p.role?(q.stack?.018:.012):0)+.040*loose+.006*Math.sqrt(loose),
    .140+(p.role?.004:0)+side*plate.z+.030*loose+.018*Math.sqrt(loose),-.20,.67,1.38-.23*loose,.16+.37*(1-loose),0];
  const approach=[.235,1.05,.36,-.46,-.09,.14,.15,0],release=[.235,1.075,.36,-.43,-.08,.13,.15,0];
  return right?track(t,[[.15,rest],[.67,approach],[1.21,contact],[5.24,contact],[5.85,release],[7.41,rest]])
    :track(t,[[0,rest],[.58,approach],[1.09,contact],[5.17,contact],[5.77,release],[7.5,rest]]);
}
