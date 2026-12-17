// Existing installed tidal cross sections, factored without changing a vertex.
// Candidate replacement boundaries and the production coast use these same rows.
import {sweetwaterChannel} from './sweetwaterGirders.mjs';
const mix=(a,b,t)=>a+(b-a)*t;

export function nativeSweetwaterBankGeometry(){
  const banks=[];
  for(let i=0;i<sweetwaterChannel.length-1;i++){
    const [x,z]=sweetwaterChannel[i], [u,v]=sweetwaterChannel[i+1];
    banks.push([x,z],[mix(x,u,.5),mix(z,v,.5)]);
  }
  banks.push(sweetwaterChannel.at(-1));
  const sides=[["n",-1],["s",1]].map(([suffix,sign])=>{
    const rows=banks.map(([x,z],i)=>{
      const prev=banks[Math.max(0,i-1)],next=banks[Math.min(banks.length-1,i+1)];
      const len=Math.hypot(next[0]-prev[0],next[1]-prev[1]);
      const nx=-(next[1]-prev[1])/len,nz=(next[0]-prev[0])/len;
      const lip=30+Math.max(0,12-3*i)+2.4*Math.sin(i*1.8+sign);
      const shelf=lip+11+4*Math.cos(i*1.4-sign);
      const row=[[18,-5.25],[lip-4,-.6],[lip,.2],[lip+5,.57],[shelf,.32],[shelf+6,-1.1]]
        .map(([d,h])=>{
          // Open the former marsh approach to the bay. Fade out the south
          // bank too, or a thin strip of upstream land closes the new inlet.
          // Cut back the old inner shoal beneath the last row of slips.
          // Leave a turning pocket beyond the seaward end of the mole.
          let mouth=sign>0&&x<303?mix(-2.7,h,Math.max(0,(x-266)/37)):h;
          if(sign<0&&x<266)mouth=Math.min(mouth,d>48?-2.5:-1.75);
          return [x+sign*d*nx,i===0?Math.min(mouth,-1.4):mouth,z+sign*d*nz];
        });
      return sign<0?row:row.reverse();
    });
    return {suffix,sign,rows};
  });
  return {axis:banks,sides};
}
