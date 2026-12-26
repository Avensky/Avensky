// Supported plate, two short forward scrapes, then a separate tool return.
// Local x is forward; z is the actor's right. No live inventory mutation.
const rise=(t,a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
const blend=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
const path=(t,keys)=>{let i=1;while(i<keys.length&&t>keys[i][0])i++;if(i===keys.length)return keys[i-1][1];return blend(keys[i-1][1],keys[i][1],rise(t,keys[i-1][0],keys[i][0]));};
export const scrapeTake={title:"Scrape scraps",solo:true,duration:9.4,
  cues:[[1.4,"Steady plate and grip scraper"],[2.36,"First scrape"],[3.6,"Lift and reset"],[4.33,"Second scrape"],[5.61,"Lift clear"],[6.64,"Dock scraper"],[7.1,"Release"],[9.4,"Rest"]]};
export const scrapeGeometry={top:.79,plate:[.43,.818,0],radius:.104,caddy:[.62,.79,0],caddyWidth:.17,caddyDepth:.25,shaft:.147,
  dock:[.43,.845,.251],startScraps:[[.411,.832,.027],[.421,.832,-.027]]};
function frame(angles){
  const [a,b,r]=angles,{sin,cos}=Math;
  return {along:[cos(a)*cos(b),sin(a),-cos(a)*sin(b)],
    normal:[sin(a)*cos(b)*sin(r)-sin(b)*cos(r),-cos(a)*sin(r),-sin(a)*sin(b)*sin(r)-cos(b)*cos(r)]};
}
export function scrapeState(time){
  const t=Math.max(0,Math.min(scrapeTake.duration,time)),g=scrapeGeometry;
  const dockAngles=[0,0,1.44],workAngles=[-.40,.91,1.44];
  const angles=path(t,[[0,dockAngles],[1.75,dockAngles],[2.36,workAngles],[5.61,workAngles],[6.64,dockAngles]]);
  const {along,normal}=frame(angles);
  const dockTip=g.dock.map((x,i)=>x+g.shaft*along[i]);
  const tip=path(t,[[0,dockTip],[1.75,dockTip],[2.05,[.38,.96,.13]],[2.36,[.378,.834,.027]],
    [3.39,[.59,.836,.027]],[3.6,[.59,.911,.027]],[4.04,[.378,.924,-.027]],[4.33,[.378,.834,-.027]],
    [5.38,[.59,.836,-.027]],[5.61,[.59,.93,-.027]],[6.08,[.50,.99,.17]],[6.64,dockTip]]);
  const center=tip.map((x,i)=>x-g.shaft*along[i]);
  const scraps=g.startScraps.map((v,i)=>{
    const a=i?4.33:2.36,b=i?5.38:3.39;
    const x=Math.max(v[0],.378+.212*rise(t,a,b)+.018);
    const fall=rise(t,a+.72*(b-a),b+.10);
    return {position:[x,.832-.029*fall,v[2]],owner:fall===1?"scrap caddy":x>.535?"in transit":"used plate"};
  });
  return {t,tip,center,angles,along,normal,scraps,working:hold(t,1.75,2.36,5.61,6.64),grip:hold(t,1.09,1.4,6.74,7.1),
    steady:hold(t,1.18,1.47,6.83,7.2),owner:t<1.75||t>=6.64?"utensil rest":"right",
    label:t<1.4?"Reach":t<1.75?"Grip":t<2.36?"Position":t<3.39?"Scrape":t<4.33?"Lift and reset":t<5.38?"Scrape":t<6.64?"Return scraper":t<7.2?"Release":t<9?"Return":"Plate cleared"};
}
export function scrapePose(time,role){
  const q=scrapeState(time),{t}=q,active=hold(t,.08,1.15,7.24,9.14);
  // Vesper can stay taller with a small hip hinge; the deeper early
  // squat hid a reachable dock contact. Dorian retains his prior fit.
  return {id:"scrapeScraps",t,role,end:scrapeTake.duration,scrape:q,active,grip:q.grip,offset:0,start:0,
    feet:[[0,0,0],[0,0,0]],gap:(role?-.024:-.035)*active,squat:(role?.085:.143)*active,
    bow:(role?.38:.33)*active,pitch:.78*active,turn:-.08*active,nod:.07*hold(t,5.61,5.93,6.41,6.84),
    face:{smile:.05+.10*hold(t,5.61,6.1,7.0,8.7),brow:.11*active,blink:hold(t,.3,.4,.46,.59)+hold(t,6.83,6.95,7.01,7.14)}};
}
export function scrapeHand(p,right,rest,track){
  const q=p.scrape,{t}=q;
  const approach=[.235,1.075,.36,-.43,-.08,.13,.15,0];
  if(!right){
    const loose=1-q.steady;
    // Preserve a millimetre-scale fitted clearance at the plate rim.
    const contact=[.43-.057+(p.role?.006:0)-.026*loose,.79+.0905+(p.role?.016:0)+.040*loose+.006*Math.sqrt(loose),
      .140+(p.role?.004:0)+.030*loose+.018*Math.sqrt(loose),-.20+(p.role?.12:0),.67,1.38-.23*loose,.16+.37*(1-loose),0];
    return track(t,[[0,rest],[.58,approach],[1.18,contact],[7.2,contact],[7.82,approach],[9.15,rest]]);
  }
  const contact=scrapeGripFrame(q,p.role);
  return track(t,[[.14,rest],[.70,approach],[1.09,contact],[7.1,contact],[7.86,approach],[9.17,rest]]);
}

// Actual fitted skin contact differs at the rack and the work angle. Ease
// the offsets with the same lift/return envelope, rather than snapping the
// handle through closed knuckles or holding a universal hand position.
export function scrapeGripFrame(q,role){
  const {along,normal,center,grip,working}=q;
  const dock=role?[-.01467,.004,.004,-.28]:[-.008,.004,.006,-.22];
  const work=role?[-.01933,-.004,.02133,-.34]:[-.012,.008,.018,-.28];
  const [f,n,l,curl]=blend(dock,work,working);
  // Ease the opening hand toward the free end while its fingers uncurl.
  // This vanishes at full grip and at release, so the tool never jumps.
  const opening=role?4*grip*(1-grip):0;
  const forward=(role?.0175:.0125)+.040*(1-grip)+f*grip-.010*opening;
  const inward=(role?.02575:.0225)+.04*(1-grip)+n*grip;
  const side=[along[1]*normal[2]-along[2]*normal[1],along[2]*normal[0]-along[0]*normal[2],along[0]*normal[1]-along[1]*normal[0]];
  const palm=center.map((v,i)=>v-(.040+forward)*along[i]-inward*normal[i]+l*side[i]*grip);
  return [...palm,...q.angles,.05+((role?.81:.72)-.05+curl)*grip,0];
}
