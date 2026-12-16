// Local +X faces the appliance. The preview matches the audited Loft 13
// exterior bounds. The articulated panel and shelves are review fixtures.
export const cabinet={width:1.225068,height:2.184513,depth:.653581};
export const hinge=[.64,.30], pull=[-.13,-.314], barRadius=.03296;
function take(empty){
  return {title:empty?"Check empty fridge":"Scan fridge shelves",solo:true,empty,duration:8.4,
    cues:[[1.25,"Grip"],[2.67,"Open"],[3.34,"Top shelf"],[4.42,"Lower shelf"],
      [5.36,empty?"Empty":"Found leftovers"],[7.02,"Close"],[7.42,"Release"],[8.4,"Rest"]]};
}
export const fridgeTakes={fridge:take(false),emptyFridge:take(true),
  leftovers:{title:"Take leftovers",solo:true,duration:11.4,
    cues:[[1.25,"Grip handle"],[2.67,"Open"],[3.78,"Reach"],[4.08,"Grip jar"],
      [4.48,"Lift"],[5.34,"Clear shelf"],[6.38,"Carry"],[7.1,"Set down"],
      [7.54,"Release jar"],[10.02,"Close"],[11.4,"Rest"]]}};

// Loft 13 kitchen island bounds, with the short edge beside the fridge.
export const island={length:3.28897,width:1.020001,height:.837209,end:.48,edge:-.35};
export const jar={radius:.033,height:.16,shelf:[.70,1.4,.043],place:[.30,island.height,-.411]};

function rise(t,a,b){
  const x=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

// A single prop travels from shelf to hand to counter. Lift before
// retracting and clear the cabinet before turning toward the island.
export function leftoversState(t){
  const lift=rise(t,4.16,4.55), out=rise(t,4.43,5.38);
  const carry=rise(t,5.14,6.55), down=rise(t,6.43,7.1);
  const [x,y,z]=jar.shelf,[u,v,w]=jar.place;
  const grip=hold(t,3.78,4.08,7.2,7.54);
  const height=y+.052*lift-.163*out-.191*carry;
  return {x:x+(.418-x)*out+(u-.418)*carry,
    y:height+(v-(y+.052-.163-.191))*down,
    z:z+(-.073-z)*out+(w+.073)*carry,
    grip,wrap:hold(t,3.29,3.78,7.54,8.04),carry,
    owner:t<4.16?"shelf":t<7.1?"left":"island"};
}

export function fridgeState(id,time){
  const {duration,empty}=fridgeTakes[id];
  const t=Math.max(0,Math.min(duration,time)), elapsed=Math.min(t,duration-t);
  const grip=rise(elapsed,.98,1.25), open=rise(elapsed,1.38,2.67);
  const angle=1.44*open, c=Math.cos(angle), s=Math.sin(angle);
  const x=hinge[0]+pull[0]*c+pull[1]*s, z=hinge[1]+pull[1]*c-pull[0]*s;
  return {t,elapsed,grip,open,angle,x,z,empty,food:id==="leftovers"?leftoversState(t):null,owner:grip===1?"right":null};
}

export function fridgePose(id,time,role){
  const q=fridgeState(id,time), {t,elapsed,open,grip,empty}=q;
  const active=rise(elapsed,.09,.96);
  if(q.food){
    const reach=hold(t,2.53,3.78,4.5,5.45);
    const look=hold(t,2.12,3.18,7.76,9.7), place=hold(t,4.65,6.73,7.4,8.63);
    return {id,t,role,end:fridgeTakes[id].duration,fridge:q,active,grip,gap:-.116*reach,offset:-.055*place,
      squat:(role?.101:.145)*place,start:0,feet:[[0,0,0],[0,0,0]],
      bow:.13*active-.088*open+.34*reach+.205*place,
      pitch:.38*active-(role?.41:.26)*look+.64*place,turn:-.16*active+.95*place,
      nod:.067*hold(t,7.14,7.46,7.52,7.88),
      face:{blink:hold(t,.32,.42,.45,.6)+hold(t,5.12,5.22,5.25,5.4)+hold(t,9.02,9.12,9.15,9.3),
        smile:.07+.23*hold(t,6.83,7.42,8.11,9.33),brow:.15*reach}};
  }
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
  if(!right && p.fridge.food){
    const q=p.fridge.food, loose=1-q.grip;
    const side=(p.role?-.2567:-.18764)-.62*q.carry;
    const radius=(p.role?.06074:.067585)+.028*loose;
    const target=[q.x+radius*Math.sin(side)-(.026+.035*q.carry)*loose,q.y+.09,-q.z+radius*Math.cos(side),
      p.role?.04:.105,(p.role?.2:.17)-.62*q.carry,p.role?-.125:-.285,.12+.24*q.grip,0];
    const free=[.146,rest[1]+.032,.301,-1.24,.06,.14,.19,0];
    return track(p.t,[[.09,rest],[.96,free],[2.48,free],[3.15,[.37,1.362,.143,.41,.51,.05,.105,0]],
      [3.78,target],[7.54,target],[7.92,[.165,1.124,.462,-.24,-.38,.04,.13,0]],[8.36,[.196,1.101,.302,-.54,.07,.14,.16,0]],[8.95,free],[10.44,free],[11.31,rest]]);
  }
  if(!right)return track(p.active,[[0,rest],[1,[.146,rest[1]+.032,.301,-1.24,.06,.14,.19,0]]]);
  // The cylindrical pull can roll in the hand as the elbow opens.
  const yaw=(p.role?.2:.17)-.58*open;
  const side=(p.role?-.2567:-.361)-.58*open;
  const radius=(p.role?.06074:.06627)+.024*(1-grip);
  const hand=[x+radius*Math.sin(side)-.033*(1-grip),1.30,z+radius*Math.cos(side),
    p.role?.04:.105,yaw,p.role?-.125:-.285,.12+.24*grip,0];
  return track(elapsed,[[.08,rest],[.56,[.31,1.146,.273,-.12,.23,.23,.12,0]],[.98,hand]]);
}
