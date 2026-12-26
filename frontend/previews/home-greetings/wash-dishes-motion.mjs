// A plate rests on a shallow removable sink rack. Steady its rim with the
// left hand, lift a sponge with the right, wipe, dock, sensor-rinse and release.
const rise=(t,a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
const path=(t,keys)=>{let i=1;while(i<keys.length&&t>keys[i][0])i++;if(i===keys.length)return keys[i-1][1];const k=rise(t,keys[i-1][0],keys[i][0]);return keys[i-1][1].map((v,j)=>v+k*(keys[i][1][j]-v));};
export const washDishesTake={title:"Wash dishes",solo:true,duration:10.4,
  cues:[[1.45,"Steady plate"],[2.2,"Lift sponge"],[2.8,"Scrub"],[5.6,"Return sponge"],[6.8,"Rinse plate"],[8.1,"Release"],[10.4,"Rest"]]};
export const washGeometry={top:.837209,plate:[.43,.837209,0],radius:.104,
  spongeSize:[.055,.036,.080],dock:[.40,.855209,.235],tap:[.46,1.115,0]};
export function washDishesState(time){
  const t=Math.max(0,Math.min(time,washDishesTake.duration)),g=washGeometry;
  const workY=g.top+.028+g.spongeSize[1]/2;
  const sponge=path(t,[[0,g.dock],[1.72,g.dock],[2.20,[.39,.956,.16]],
    [2.8,[.40,workY,.031]],[3.27,[.46,workY,.031]],[3.73,[.460,workY,.032]],
    [4.18,[.43,workY,.032]],[4.63,[.398,workY,.030]],[5.08,[.445,workY,.032]],
    [5.58,[.40,.959,.15]],[6.32,g.dock]]);
  return {t,plate:g.plate,sponge,grip:hold(t,1.05,1.47,6.43,6.95),
    steady:hold(t,1.18,1.50,8.00,8.42),
    owner:t<1.72||t>=6.32?"sponge rest":"right",
    dirt:[1-rise(t,3.15,3.59),1-rise(t,4.25,4.65)],water:hold(t,6.8,7.03,7.75,8.00),
    label:t<1.5?"Reach":t<1.72?"Grip":t<2.8?"Lift sponge":t<5.08?"Scrub":t<6.32?"Dock sponge":t<6.8?"Release sponge":t<8.00?"Rinse":t<8.42?"Release plate":t<10.2?"Return":"Rest"};
}
export function washDishesPose(time,role){
  const q=washDishesState(time),{t}=q,active=hold(t,.08,1.16,8.46,10.15);
  return {id:"washDishes",t,role,end:washDishesTake.duration,washDishes:q,active,gap:(role?.012:-.010)*active,offset:0,start:0,
    feet:[[0,0,0],[0,0,0]],squat:(role?.085:.143)*active,bow:(role?.28:.29)*active,pitch:.78*active,turn:.06*hold(t,.8,1.6,6.2,7.1),
    nod:.045*hold(t,6.8,7.2,7.7,8.1),
    face:{smile:.06+.14*hold(t,7.6,8.2,9.5,10.2),brow:.12*active,blink:hold(t,.3,.4,.46,.59)+hold(t,6.42,6.54,6.6,6.75)}};
}
export function washDishesHand(p,right,rest,track){
  const q=p.washDishes,{t}=q;
  const approach=[.235,1.075,.36,-.43,-.08,.13,.15,0];
  if(!right){
    const loose=1-q.steady;
    const k=[q.plate[0]+p.gap-.057+(p.role?.006:0)-.026*loose,
      q.plate[1]+.0905+(p.role?.016:0)+.040*loose+.006*Math.sqrt(loose),
      .140+(p.role?.004:0)+.030*loose+.018*Math.sqrt(loose),
      -.20+(p.role?.12:0),.67,1.38-.23*loose,.16+.37*(1-loose),0];
    if(p.role){const fit=[.013696,-.006841,.012394,.034011,.111175,.009293,-.046801];for(let i=0;i<fit.length;i++)k[i]+=fit[i]*(1-loose);}
    return track(t,[[0,rest],[.58,approach],[1.18,k],[8.42,k],[9.06,approach],[10.08,rest]]);
  }
  const loose=1-q.grip,[x,y,z]=q.sponge;
  // Opposed near-thumb / far-middle grip, with another supporting
  // digit. Lift the open hand straight off the sponge before returning.
  // Vesper offsets were fitted on the actual skinned hand; Dorian uses
  // the same authored grip as a starting point until his outfit is installed.
  const k=[x+p.gap-.023+.001532-.024*loose,
    y+.037+.029850+.047*loose+.017*Math.sqrt(loose),
    z+.022-.034798+.024*loose,-.18+.052857,.42+.217782,1.50+.193932,
    .12+(.22+.113708)*q.grip,0];
  // Fit the corset-and-pants Vesper's actual fingers to the sponge.
  // The offsets are coherent through the grip envelope.
  return track(t,[[.12,rest],[.62,approach],[1.05,k],[6.95,k],[7.53,approach],[8.50,rest]]);
}
