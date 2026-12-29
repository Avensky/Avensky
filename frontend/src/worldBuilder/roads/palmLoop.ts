// Regenerate the shared mesh with buildPalmLoop(crossing) after changing
// either approach. Distances are in the normal world's one-metre frame.
type P = number[];
type Face = P[];
type Plan = {south: P[]; stations: P[]};
const quad=(dst:Face[],a:P,b:P,c:P,d:P)=>dst.push([a,b,c],[a,c,d]);
const ease=(v:number)=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};
function at(rows:P[],x:number) {
  const i=Math.max(1,rows.findIndex(p=>p[0]>=x)), a=rows[i-1],b=rows[i];
  if(x<a[0] || x>b[0]) throw Error("Loop outside profile");
  return a.map((v,j)=>v+(b[j]-v)*(x-a[0])/(b[0]-a[0]));
}

// Integrate a constant descent between two vertical curves. The entrance
// and exit are tangent to level pavement, with no short steep grade spike.
export function loopGrade(start:number,end:number,t:number,transition=.18) {
  const a=Math.min(t,1-t);
  const distance=(a<transition ? a*a/(2*transition) : a-transition/2)/(1-transition);
  return start+(end-start)*(t<.5 ? distance : 1-distance);
}

export function buildPalmLoop(plan:Plan) {
  const deck:Face[]=[], soil:Face[]=[], rows:P[]=[], route:P[]=[];
  const radius=42.5, half=3.25, cx=7000, count=81;
  function verge(x:number) {
    const [,y,c,n,,,,s]=at(plan.stations,x);
    return [x,y-(c-n)*s,n];
  }
  const [,start,edge]=verge(cx),cz=edge-half-radius;
  const main=(z:number)=>at(plan.south,z);
  const finish=main(cz)[2];
  // The sides are always in travel order, from the yellow edge to white.
  // Shoulder and toe positions are measured from the pavement edges.
  let previous:P[]=[];
  function section(row:P[],outer:number,inner:number) {
    const [x,y,z,dx,dz]=row, w=Math.hypot(dx,dz);
    const p=(side:number,d:number,h:number)=>[x+dx*side*(1+d/w),h,z+dz*side*(1+d/w)];
    const profile=[p(1,outer,Math.min(1.85,y-.6)),p(1,outer*.16,y-.32),p(1,0,y-.21),
      p(-1,0,y-.21),p(-1,inner*.16,y-.32),p(-1,inner,Math.min(1.85,y-.6))];
    if(previous.length) {
      const [a,b,c,u,v]=rows[rows.length-1];
      quad(deck,[a+u,b,c+v],[a-u,b,c-v],p(-1,0,y),p(1,0,y));
      if(rows.length<=count) soil.push([previous[5],profile[5],[cx,1.75,cz]]);
      for(let j=1;j<profile.length;j++)
        quad(soil,previous[j-1],previous[j],profile[j],profile[j-1]);
    }
    previous=profile;
    rows.push(row);
  }
  // Flare out of the outer westbound through lane, clear of the bridge rail.
  for(const x of [7048,7034,7023,7015.635,7010,7005.635]) {
    const [,,c,n,,,,s]=at(plan.stations,x);
    const z=x===7005.635 ? edge-2.2 : x===7010 ? edge+.13 : n+4.5*(1-ease((7034-x)/31));
    route.push([x,at(plan.stations,x)[1]-Math.abs(c-z)*s,z]);
  }
  const nose=[cx,start,edge-2*half];
  deck.push([verge(cx),nose,verge(7005.635)],[verge(7005.635),nose,verge(7015.635)]);
  soil.push([verge(cx),nose,verge(7015.635)].map(([x,y,z])=>[x,y-.28,z]));
  for(let i=0;i<=count;i++) {
    const t=i/count, angle=1.5*Math.PI*t, u=-Math.sin(angle),v=Math.cos(angle);
    const x=cx+radius*u,z=cz+radius*v, y=loopGrade(start,finish,t);
    // A short retaining slope faces Palm at the mouth. Open out into the
    // landscaped bank as the arc pulls away from the avenue.
    const reach=.48+8.5*ease(i/16)*(1-ease((i-64)/17));
    const last=previous[2];
    section([x,y,z,half*u,half*v],reach,14);
    // Bury the outside shoulder in the approach fill. Keep the earth
    // lower than both decks as the gap opens toward the north.
    if(i>0 && i<=22) {
      const rim=(p:P)=>{const [a,h,b]=verge(p[0]);return [a,h-.31,b];};
      const cur=previous[2];
      if(i===1) soil.push([last,cur,rim(cur)]);
      else quad(soil,last,cur,rim(cur),rim(last));
    }
    route.push([x,y,z]);
  }
  // Close the interior under the fourth quadrant, behind the high
  // approach. This stays low so the hill can meet the Palm abutment.
  const inner=radius-half-14;
  const fill=(t:number)=>[cx+inner*Math.cos(t),1.75,cz+inner*Math.sin(t)];
  for(let i=0;i<9;i++) soil.push([[cx,1.75,cz],fill(i*Math.PI/18),fill((i+1)*Math.PI/18)]);
  // Carry the loop beside I-5 under Palm. The final guide lands in the
  // through lane before the acceleration lane disappears.
  const outset=main(cz)[1]-8.95-(cx+radius+half);
  for(const z of [14612,14622,14635.387,14647.5,14660,14672,14690,14700,14720,14745,14765]) {
    const [,x,y]=main(z), right=x-8.95-outset*(1-ease((z-cz)/20));
    const w=half-(half-.055)*ease((z-14685)/80);
    section([right-w,y,z,w,0],.48,14-10*ease((z-cz)/34));
    const k=ease((z-14660)/85);
    route.push([right-w+(x-5.475-(right-w))*k,y,z]);
  }
  // Continuous support under the approach and both shoulders, even at an
  // unoccupied sector. The open span under the bridge stays at I-5 grade.
  for(let i=1;i<plan.south.length && plan.south[i-1][0]<14795;i++) {
    const toe=([z,x,y]:P,d:number)=>[x+d,y-.47,z];
    const a=plan.south[i-1],b=plan.south[i];
    quad(soil,toe(a,-13),toe(a,12),toe(b,12),toe(b,-13));
  }
  return JSON.parse(JSON.stringify({center:[cx,cz],radius,count,rows,deck,soil,route},
    (_,v)=>typeof v==="number"?Math.round(v*10000)/10000:v)) as
    {center:P;radius:number;count:number;rows:P[];deck:Face[];soil:Face[];route:P[]};
}
