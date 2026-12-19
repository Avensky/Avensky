import { island } from "./fridge-motion.mjs";
import { pancake, panPoint, skillet, skilletHands } from "./flip-motion.mjs";

export const plateTake={title:"Transfer to a plate",solo:true,duration:6.8,
  cues:[[1.62,"Grip griddle"],[2.39,"Lift"],[3.1,"Tilt"],[3.48,"Slide"],
    [3.82,"Guide onto plate"],[4.43,"Level"],[5.06,"Set down"],[5.61,"Release"],[6.8,"Rest"]]};
export const plate={x:.625,y:island.height+.02,radius:.105};
export const griddle={x:.389,edge:.12};
function rise(t,a,b){
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function plateState(time){
  const t=Math.max(0,Math.min(plateTake.duration,time));
  const lift=hold(t,1.72,2.39,4.43,5.06);
  const tip=hold(t,2.48,3.1,3.93,4.43);
  const {radius:r,half:h}=pancake;
  const angle=.38,edge=griddle.edge,bridge=rise(t,3.48,3.82);
  // The leading edge meets the plate as the centre crosses the lip.
  // Lift slightly while drawing back to keep both surfaces in contact.
  const height=plate.y+(edge+r+r*bridge)*Math.sin(angle);
  // Couple the initial withdrawal to the slide. An independent easing
  // pulled the food back 2 mm at 3.79 s, just before release.
  const reach=.04*rise(t,2.24,3.1)-.018*bridge-.022*rise(t,3.82,4.23);
  const pan={x:griddle.x+reach,tilt:-angle*tip,
    y:skillet.floor+.082*lift+(height-skillet.floor-.082)*tip};
  const d=edge*rise(t,3.04,3.48)+r*bridge;
  let cake;
  if(t<=3.82){
    const [x,y]=panPoint(pan,d,h);
    cake={x,y,angle:pan.tilt};
  }else{
    // Once the trailing edge clears the blade, settle around the front contact.
    const settle=rise(t,3.82,3.99),tilt=-angle*(1-settle);
    const front=griddle.x+.022+(edge+2*r)*Math.cos(angle);
    const x0=front+(plate.x+r-front)*settle;
    const [x,y]=panPoint({x:x0,y:plate.y,tilt},-r,h);
    cake={x,y,angle:tilt};
  }
  return {t,pan,cake,lift,tip,...skilletHands(t,pan),owner:lift>0?"both":"hob",
    support:t<3.48?"griddle":t<3.82?"both":"plate"};
}

export function platePose(time,role){
  const plate=plateState(time),{t,lift,tip}=plate;
  const active=hold(t,.04,1.12,5.56,6.76),follow=hold(t,2.75,3.5,4.39,5.07);
  return {id:"plate",t,role,end:plateTake.duration,plate,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,
    gap:(role?-.028:.004)*active-.012*tip,squat:(role?.057:.079)*active-.028*lift,
    bow:.251*active-.055*lift+.039*tip,pitch:.69*active-.11*lift-.11*follow,
    turn:.15*hold(t,.08,.67,.93,1.62),nod:.056*hold(t,4,4.23,4.27,4.56),
    face:{smile:.06+.21*hold(t,3.93,4.43,5.54,6.74),brow:.19*follow,
      blink:hold(t,.29,.39,.43,.56)+hold(t,4.48,4.57,4.62,4.76)}};
}
