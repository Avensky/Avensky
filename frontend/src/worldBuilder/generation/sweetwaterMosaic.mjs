// Two shell gardens inside the trolley / freeway wedges, in game metres.
// The stone inlay is drawn on the same sloped plane as the solid shoulder.
// Each site is [bank, upstream corner x, z, run, lateral shift, width].
const sites=[['north',325,780,68,10.5,19],['south',365,963,62,14,18]];
function garden([,x,z,length,shift,width]) {
  return (u,v,h=0)=>[x+shift*u/length+v,1.08+.047*v+.003*u+h,z+u];
}
export function mosaicProfiles(){
  return sites.map(site=>{
    const [name,,,length,,w]=site,at=garden(site);
    const strip=[-5,0,length,length+5].map((u,i)=>
      [-4,0,w,w+4].map((v,j)=>{
        const p=at(u,v);
        if(!i||i===3||!j||j===3)p[1]=-1.3;
        return p;
      }));
    return ['garden-'+name,'Sweetwater shell garden',strip,'#988478','dirt'];
  });
}

// Use the existing batched waterfront meshes. No painted stone is a new
// driving surface, navigation link or solid obstruction on the shoulder.
export function sweetwaterMosaic(){
  const parts=[];
  for(const site of sites){
    const [name,,,L,,W]=site,at=garden(site),group='garden-'+name;
    const chalk='#f3ecdc',lime='#d8dfd1',sage='#969e83',ochre='#d7b578';
    const stone=['#75665b','#807367','#9b8978','#aea18e','#ccba9c'];
    let seed=L*1387;
    function rand(){seed=seed*16807%2147483647;return seed/2147483647}
    function tri(a,b,c,color,h,detail=0){
      const pt=([u,v])=>at(u,v,h);
      if((b[0]-a[0])*(c[1]-a[1])<(b[1]-a[1])*(c[0]-a[0]))[b,c]=[c,b];
      parts.push({shape:'triangle',group,detail,color,points:[pt(a),pt(b),pt(c)]});
    }
    function fan(u,v,ru,rv,color,h,n=24,inner=1,detail=0){
      const point=i=>{
        const r=(i%2?inner:1),a=i*2*Math.PI/n;
        return [u+ru*r*Math.cos(a),v+rv*r*Math.sin(a)];
      };
      for(let i=0;i<n;i++)tri([u,v],point(i),point(i+1),color,h,detail);
    }
    // Narrow sea-foam bands trace the edge of the sand on either side.
    function bands(t){
      const u=1+(L-2)*t,amp=Math.min(1,Math.sqrt(t*(1-t))*2.2);
      const lo=4.85+.61*Math.sin(t*24)+.35*Math.cos(t*35);
      const hi=W-3.55+.67*Math.sin(t*17)-.63*Math.cos(t*23);
      return [1,lo,lo+.55,hi-.65,hi,W-.8].map(v=>[u,W/2+(v-W/2)*amp]);
    }
    for(let i=0;i<54;i++){
      const a=bands(i/54),b=bands((i+1)/54);
      [sage,lime,ochre,lime,sage].forEach((color,j)=>{
        if(i)tri(a[j],b[j],a[j+1],color,.035);
        if(i<53)tri(a[j+1],b[j],b[j+1],color,.035);
      });
    }
    const mid=W*.55;
    fan(L*.5,mid,L*.331,3.84,'#c2a693',.05,48);
    for(const t of [.37,.625]){
      const u=L*t;
      fan(u,mid,5.1,2.55,lime,.069);
      fan(u,mid,4.3,2.02,'#b69c76',.086);
      for(let i=0;i<20;i++){
        const theta=rand()*6.28,r=Math.sqrt(rand()),size=.25+rand()*.66;
        const x=u+3.28*Math.cos(theta)*r,z=mid+1.45*Math.sin(theta)*r;
        parts.push({group,shape:'cylinder',position:at(x,z,.08+size*.12),
          color:stone[i%stone.length],size:[size,.35*size,.78*size],yaw:theta,detail:i<9?0:1});
      }
    }
    for(let i=0;i<10;i++){
      const u=(.135+.08*i)*L,v=3+.32*Math.sin(i*2);
      if(i%2===0)fan(u,v,1.27,1.19,chalk,.071,10,.43);
      else{
        // Individual ribs of a scallop shell.
        const edge=j=>[u+1.53*Math.sin(j*.185),v-.81+1.84*Math.cos(j*.185)];
        for(let j=-5;j<5;j++)tri([u,v-.84],edge(j),edge(j+1),j%2?chalk:'#dfdcc6',.079);
      }
    }
    for(let i=0;i<7;i++){
      const u=L*(.17+i*.109),v=W-1.97;
      if(i%3===0)fan(u,v,.88,.84,chalk,.078,10,.43);
      else for(const s of [-1,1]){
        tri([u,v-.16],[u+.93*s,v+.65],[u+.5*s,v+.04],chalk,.072);
        tri([u+.5*s,v+.04],[u+.93*s,v+.65],[u+1.68*s,v+.38],chalk,.072);
      }
    }
    // Seeded gravel is restricted to the closest view.
    for(let i=0;i<640;i++){
      const u=.1+rand()*(L-.2),v=.1+rand()*(W-.2),r=.036+rand()*.076;
      tri([u-r,v],[u,v-r],[u+r,v+r],stone[i%5],.096,2);
    }
  }
  return parts;
}
