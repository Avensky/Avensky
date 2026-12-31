// Coordinates relative to the round table, before rotating for the selected actor.
export const wipeTake={title:"Wipe a spill",solo:true,duration:6.6,
  cues:[[.75,"Reach"],[1.4,"Press"],[2.52,"Sweep"],[3.53,"Gather"],[4.33,"Finish"],
    [5.2,"Release"],[6.6,"Rest"]]};
export const wipeCup=[.06,.797,.136];
export const clothSize=[.184,.018,.132];

function ease(t,a,b){
  const u=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return u*u*(3-2*u);
}

export function wipeState(time){
  const t=Math.max(0,Math.min(time,wipeTake.duration)), elapsed=Math.min(t,wipeTake.duration-t);
  const press=ease(elapsed,1.19,1.4);
  const sweep=ease(t,1.48,2.52), gather=ease(t,2.52,3.53);
  const finish=ease(t,3.53,4.33), park=ease(t,4.33,5.12);
  const x=.193-.144*sweep+.133*gather-.106*finish+.117*park;
  const z=-.136-.022*sweep+.098*gather-.004*finish-.072*park;
  const label=elapsed<1.19 ? (t<2?"Reach":"Return") : t<1.48?"Press":t<2.52?"Sweep":
    t<3.53?"Gather":t<4.33?"Finish":t<5.12?"Park":"Release";
  return {t,elapsed,x,z,press,label,owner:elapsed>=1.4?"right":"table"};
}

// Derive first full coverage once so scrubbing and interrupted replays
// show the same wet patches as uninterrupted playback.
export const spill=[
  [.062,-.157,.032],[.04,-.15,.02],[.026,-.185,.009],[.068,-.109,.019],
  [.054,-.081,.013],[.033,-.062,.006],[.083,-.06,.009],[.107,-.038,.005],
].map(([x,z,r])=>{
  for(let frame=89;frame<=307;frame++){
    const t=frame/60, q=wipeState(t);
    if(Math.abs(x-q.x)+r<clothSize[0]/2 && Math.abs(z-q.z)+r<clothSize[2]/2)
      return {x,z,r,clearedAt:t};
  }
  throw Error("Wipe misses spill");
});

export function wipeHand(p,lap,track){
  const {elapsed,x,z,press}=p.wipe;
  const clear=[.219,.965,.271,.08,.24,1.02,.07,0];
  const over=[p.gap-x-.032,.91,-z,.02,.18,1.47,.01,0];
  // Match the thumb pad and index to the folded linen on each fitted rig.
  const [y,pitch,roll]=p.role ? [.8419,-.147,1.525] : [.8431,-.186,1.49];
  const contact=[p.gap-x-.032,y-.001*press,-z,pitch,.18,roll,0,0];
  return track(elapsed,[[.05,lap],[.59,clear],[1,over],[1.25,contact]]);
}
