// One used tumbler, one sensor tap, one drainboard. Coordinates are in
// the standing actor's facing frame; the whole station mirrors for Vesper.
const rise=(t,a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
const path=(t,keys)=>{let i=1;while(i<keys.length&&t>keys[i][0])i++;if(i===keys.length)return keys[i-1][1];const k=rise(t,keys[i-1][0],keys[i][0]);return keys[i-1][1].map((v,j)=>v+k*(keys[i][1][j]-v));};
export const rinseCupTake={title:"Rinse a cup",solo:true,duration:9.8,cues:[[1.45,"Grip cup"],[2.60,"Fill"],[4,"Swirl"],[5.40,"Drain"],[7.40,"Set down"],[7.90,"Release"],[9.8,"Rest"]]};
export const rinseCupGeometry={top:.837209,radius:.040,height:.092,wall:.003,
  dock:[.35,.883209,.235],tap:[.47,1.145,0],basinFloor:.642209};
export function rinseCupState(time){
  const t=Math.max(0,Math.min(time,rinseCupTake.duration)),g=rinseCupGeometry;
  const center=path(t,[[0,g.dock],[1.65,g.dock],[2.15,[.43,1.025,.19]],
    [2.60,[.47,1.035,0]],[3.80,[.47,1.035,0]],[4.20,[.43,1.03,.09]],
    [4.65,[.46,1.04,.06]],[5.05,[.43,1.035,.09]],[6.34,[.43,1.035,.09]],
    [6.90,[.43,1.025,.21]],[7.40,g.dock]]);
  const tilt=path(t,[[0,[0]],[3.80,[0]],[4.20,[-.18]],[4.65,[.12]],[5.05,[0]],
    [5.85,[-1.74]],[6.34,[-1.74]],[6.90,[0]]])[0];
  const filling=hold(t,2.6,2.77,3.55,3.80),draining=hold(t,5.39,5.68,6.10,6.34);
  const fill=.60*rise(t,2.6,3.80)*(1-rise(t,5.39,6.34));
  const grip=hold(t,1.06,1.45,7.55,7.96);
  return {t,center,tilt,grip,fill,filling,draining,residue:1-rise(t,4.00,5.05),
    owner:t<=1.65||t>=7.40?"drainboard":"right",
    label:t<1.06?"Reach":t<1.65?"Grip":t<2.6?"Lift":t<3.80?"Fill":t<5.05?"Swirl":t<6.34?"Drain":t<7.4?"Set down":t<7.96?"Release":t<9.6?"Return":"Rest"};
}
export function rinseCupPose(time,role){
  const q=rinseCupState(time),{t}=q,active=hold(t,.08,1.18,7.96,9.55);
  const lift=hold(t,1.65,2.15,6.90,7.40);
  return {id:"rinseCup",t,role,end:rinseCupTake.duration,rinseCup:q,active,gap:0,offset:0,start:0,
    cup:q.center,grip:q.grip,reach:hold(t,.50,1.10,7.96,8.70),
    feet:[[0,0,0],[0,0,0]],squat:(role?.112:.145)*active-.026*lift,bow:.32*active-.13*lift,pitch:.65*active,
    nod:.045*hold(t,6.35,6.60,7.0,7.35),face:{smile:.06+.16*hold(t,6.4,7.1,8.8,9.5),brow:.10*active,
      blink:hold(t,.30,.41,.46,.59)+hold(t,6.4,6.51,6.57,6.70)}};
}
export function rinseCupHand(p,right,rest,track){
  if(!right)return rest;
  const q=p.rinseCup,[x,y,z]=q.center,loose=1-q.grip;
  const fit=p.role?[-.026,.005,.064,.04,.20,-.125,.36]:[-.018,.008,.066,.105,.17,-.285,.36];
  if(p.role){const adjustment=[-0.001766596,0.003500815,0.003080591,0.000935532,0.031758874,0.175253280,0.226279048];for(let i=0;i<7;i++)fit[i]+=adjustment[i];}
  const target=[x+fit[0]-.02*loose,y+fit[1]+.015*loose,z+fit[2]+.035*loose,
    fit[3]-.10*loose,fit[4]-.04*loose,fit[5]-(p.role?.175253280*loose:0),.12+(fit[6]-.12)*q.grip,0];
  const ready=[.20,1.03,.31,-.43,-.08,.13,.15,0];
  return track(q.t,[[.12,rest],[.62,ready],[1.06,target],[7.96,target],[8.52,ready],[9.48,rest]]);
}
// Rotate entire grip, including palm plane, about the cup's centre.
export function rotateRinseGrip(q,palm,along,normal){
  const c=Math.cos(q.tilt),s=Math.sin(q.tilt),[,y,z]=q.center;
  const dy=palm[1]-y,dz=palm[2]-z;
  palm[1]=y+c*dy-s*dz;palm[2]=z+s*dy+c*dz;
  for(const v of [along,normal])[v[1],v[2]]=[c*v[1]-s*v[2],s*v[1]+c*v[2]];
}

// The thumb folds toward the cup wall (not over the rim) on the fitted Vesper.
export function rinseCupThumb(segment){return [[-0.10502588342959578,0.5570133363938684,1.0318153760466513],[0.3543761112189969,-0.3017796562194758,1.0040646501152792]][segment];}
