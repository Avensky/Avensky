import { boardTop } from "./produce-motion.mjs";

export const burntTake={title:"Notice burnt food",solo:true,duration:7.4,
  cues:[[.96,"Notice smoke"],[2.04,"Pull back"],[3.83,"Waft away"],[4.91,"Lower hand"],[6.18,"Inspect meal"],[7.4,"Rest"]]};
export const burntPan={x:.455,z:-.065,radius:.136,floor:boardTop+.012,rim:boardTop+.045};
function rise(t,a,b){
  const x=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function burntState(time){
  const t=Math.max(0,Math.min(burntTake.duration,time));
  // The hob is already off; the single spoiled meal stays in the pan.
  return {t,burnt:true,heating:false,smoke:.84-.58*rise(t,1.2,7.4),
    notice:hold(t,.32,.96,1.25,1.88),recoil:hold(t,1.02,1.82,4.04,5.1),
    waft:hold(t,1.53,2.36,3.83,4.91),inspect:hold(t,4.72,5.61,6.22,7.36)};
}
export function burntParticle(q,i){
  const phase=(q.t*(.57+.037*(i%4))+i*.618034)%1,angle=i*2.4+phase*2.2;
  const spread=.025+.066*phase;
  return {x:burntPan.x+.08*phase*phase+spread*Math.cos(angle),
    y:burntPan.rim+.34*phase,z:burntPan.z+spread*Math.sin(angle),
    size:(.014+.031*phase)*Math.sin(Math.PI*phase)*q.smoke,
    opacity:.32*Math.sin(Math.PI*phase)*q.smoke};
}

export function burntPose(time,role){
  const burnt=burntState(time),{t,notice,recoil,waft,inspect}=burnt;
  return {id:"burnt",t,role,end:burntTake.duration,burnt,active:waft,offset:0,start:0,
    feet:[[0,0,0],[0,0,0]],gap:.043*recoil,squat:.018*notice+.012*inspect,
    bow:.10*notice-.16*recoil+.085*inspect,
    pitch:.32*notice-.11*recoil+.36*inspect,
    turn:.17*recoil-.09*inspect,nod:.035*notice,
    face:{smile:0,brow:.42*notice+.48*recoil+.15*inspect,
      blink:.86*hold(t,1.21,1.48,1.85,2.13)+.72*hold(t,2.87,3.07,3.12,3.30)+.62*hold(t,5.44,5.53,5.56,5.68)}};
}

// Waft along the right side of the face, never reach into the hot pan.
// The free arm remains relaxed. Both hands return exactly to rest.
export function burntHand(p,right,rest,track,h){
  if(!right)return rest;
  const clear=[.186,h-.27,.32,-.42,.06,.12,.18,0];
  const down=[.258,h-.095,.315,.49,-.10,.15,.10,0];
  const away=[.29,h+.07,.344,1.18,-.14,.29,.055,0];
  const inAir=[.28,h+.11,.205,1.20,.22,.30,.07,0];
  return track(p.t,[[0,rest],[1.38,rest],[1.79,clear],[2.14,down],[2.45,inAir],
    [2.81,away],[3.17,inAir],[3.59,away],[3.89,down],[4.38,clear],[4.95,rest]]);
}
