// Local +X faces the appliance. The preview matches the audited Loft 13
// exterior bounds. The articulated panel and shelves are review fixtures.
export const cabinet={width:1.225068,height:2.184513,depth:.653581};
export const hinge=[.64,.30], pull=[-.13,-.314], barRadius=.03296;
function take(empty){
  return {title:empty?"Check empty fridge":"Scan fridge shelves",solo:true,empty,duration:8.4,
    cues:[[1.25,"Grip"],[2.67,"Open"],[3.34,"Top shelf"],[4.42,"Lower shelf"],
      [5.36,empty?"Empty":"Found leftovers"],[7.02,"Close"],[7.42,"Release"],[8.4,"Rest"]]};
}
export const fridgeTakes={fridge:take(false),emptyFridge:take(true)};
function rise(t,a,b){
  const x=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function fridgeState(id,time){
  const {duration,empty}=fridgeTakes[id];
  const t=Math.max(0,Math.min(duration,time)), elapsed=Math.min(t,duration-t);
  const grip=rise(elapsed,.98,1.25), open=rise(elapsed,1.38,2.67);
  const angle=1.44*open, c=Math.cos(angle), s=Math.sin(angle);
  const x=hinge[0]+pull[0]*c+pull[1]*s, z=hinge[1]+pull[1]*c-pull[0]*s;
  return {t,elapsed,grip,open,angle,x,z,empty,owner:grip===1?"right":null};
}

export function fridgePose(id,time,role){
  const q=fridgeState(id,time), {t,elapsed,open,grip,empty}=q;
  const active=rise(elapsed,.09,.96);
  const low=hold(t,3.52,4.37,4.56,5.18), found=hold(t,4.64,5.16,5.6,6.24);
  const check=hold(t,2.16,3.12,5.55,6.89);
  return {id,t,role,end:fridgeTakes[id].duration,fridge:q,active,grip,gap:0,offset:0,
    bow:.13*active-.088*open+.12*low,
    pitch:.38*active-(role?.46:.34)*check+.48*low+.14*found,
    turn:-.16*active-.16*check+.13*low+(empty?.105*found*Math.sin(7*(t-4.64)):0),
    nod:empty?0:.088*hold(t,5.06,5.27,5.31,5.56),
    face:{blink:hold(t,.32,.42,.45,.6)+hold(t,3.58,3.67,3.71,3.85)+hold(t,6.86,6.97,7,7.15),
      smile:.07+(empty?-.06:.32)*found,brow:.13*check+(empty?.43:.14)*found}};
}

export function fridgeHand(p,right,rest,track){
  const {elapsed,x,z,grip,open}=p.fridge;
  if(!right)return track(p.active,[[0,rest],[1,[.146,rest[1]+.032,.301,-1.24,.06,.14,.19,0]]]);
  // The cylindrical pull can roll in the hand as the elbow opens.
  const yaw=(p.role?.2:.17)-.58*open;
  const side=(p.role?-.2567:-.361)-.58*open;
  const radius=(p.role?.06074:.06627)+.024*(1-grip);
  const hand=[x+radius*Math.sin(side)-.033*(1-grip),1.30,z+radius*Math.cos(side),
    p.role?.04:.105,yaw,p.role?-.125:-.285,.12+.24*grip,0];
  return track(elapsed,[[.08,rest],[.56,[.31,1.146,.273,-.12,.23,.23,.12,0]],[.98,hand]]);
}
