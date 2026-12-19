import {strandTrack, strandX} from './strandPlan.mjs';

// Keep paint, compacted verges and amenities in their own distance bands.
// The paved path itself is a solid strip generated from these same rows.
export function strandTrail(){
  const parts=[],rows=strandTrack();
  let section=0,seed=75009;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  function triangle(a,b,c,color,detail=1){
    const points=(b[2]-a[2])*(c[0]-a[0])>(b[0]-a[0])*(c[2]-a[2])?[a,b,c]:[a,c,b];
    parts.push({group:'trail',section,shape:'triangle',points,color,detail});
  }
  const solid=(position,size,color,yaw=0,detail=1,shape='box')=>
    parts.push({group:'trail',section,shape,position,size,color,yaw,detail});
  const offset=([x,y,z,nx,nz],d,h)=>[x+nx*d,y+h,z+nz*d];
  let distance=0;
  for(let i=1;i<rows.length;i++){
    section=i-1;
    const a=rows[i-1],b=rows[i],n=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const sample=t=>a.map((v,k)=>v+(b[k]-v)*t);
    function band(l,r,c,d,h=.022,h2=h,start=a,end=b){
      const p=offset(start,l,h),q=offset(end,l,h),u=offset(start,r,h2),v=offset(end,r,h2);
      triangle(p,q,u,c,d);triangle(q,v,u,c,d);
    }
    for(const sign of [-1,1]){
      band(1.9*sign,2.6*sign,'#ac966f',0,-.005,-.38);
      band(1.64*sign,1.75*sign,'#faf3da',1);
    }
    // Continue dash phase and match the fitted height through every joint.
    for(let s=Math.floor(distance/5)*5;s<distance+n;s+=5){
      if(s+2<=distance)continue;
      const m=sample(Math.max(0,(s-distance)/n)),e=sample(Math.min(1,(s+2-distance)/n));
      band(-.068,.068,'#f7ce56',1,.027,.027,m,e);
    }
    distance+=n;
    const z=a[2];
    if(z<557||Math.abs(z-612)<39||Math.abs(z-681)<36||Math.abs(z-1199)<29||z>1755)continue;
    const yaw=Math.atan2(-a[4],a[3]);
    // Seat and backrest on small bayside pads. Keep both park connections open.
    if(i%6===1&&![953,1002,1364].some(t=>Math.abs(z-t)<10)){
      const [x,,v]=offset(a,3.95,0);
      solid([x,1.045,v],[2.8,.115,5.25],'#d2c6aa',yaw);
      solid([x,1.55,v],[.54,.1,2.42],'#865c3b',yaw);
      solid([x+.23*a[3],1.84,v+.23*a[4]],[.095,.43,2.42],'#9d754c',yaw);
      for(const t of [-.89,.89])solid([x+t*Math.sin(yaw),1.32,v+t*Math.cos(yaw)],[.36,.46,.13],'#434c45',yaw);
    }
    // Clumps of salt grass and warm dune sand soften the ocean side.
    for(let j=0;j<6;j++){
      const t=z+random()*12,x=strandX(t)-(12+random()*7)*Math.hypot(1,a[4]);
      const size=.45+random()*.68,theta=random()*6.28;
      for(let k=0;k<5;k++){
        const u=theta+1.257*k,dx=Math.cos(u)*size,dz=Math.sin(u)*size;
        triangle([x+.19*dz,.91,t-.19*dx],[x-.19*dz,.91,t+.19*dx],
          [x+dx,1.06+size*random()*.56,t+dz],['#908945','#a89856','#778756'][k%3],k<2?1:2);
      }
    }
  }
  return parts;
}
