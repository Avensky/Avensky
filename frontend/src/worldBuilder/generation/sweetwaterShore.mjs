// Cross sections in the same compressed game frame as the two public
// docks and the home launch. The channel lies south of the basin (+Z).
// Each terminal station is [z, west face, east face, crown height].
export const terminal=[
  [631,228,239,.39],[642,222,240,.57],[653,211,241,.88],
  [663,188,242,1.11],[676,177,242,1.15],[697,177,240,1.15],
  [701,166,239,1.15],[714,164,239,1.15],[775,164,239,1.15],
  [795,164,244,1.15],[804,171,249,1.15],[817,181,252,1.15],
  [820,203,252,1.15],[825,205,252,-2.8],
];
// Stations along the tide cut. The riparian side narrows under the bike
// bridge. Open ends lead to the upper inlet and to the marina channel.
export const tidalCreek=[
  [648,240,247,258],[661,241,259,270],[674,241,266,277],
  [688,240,263,276],[696,239,252,285],[707,239,246,282],
  [718,239,254,282],[724,239,262,277],[735,239,265,278],
  [746,239,262,278],[752,239,255,287],[762,239,249,286],
  [774,239,253,284],[786,242,261,278],[797,245,265,279],
  [807,249,264,283],[816,251,264,287],[832,250,261,284],
];
// Rock-armoured mole encloses the west side of Marshlight. Leave a
// throat at the south end to turn between the slips and Sweetwater.
export const mole=[[816,204,214],[838,204,214],[885,205,214],[895,207,213],[898,208,212]];
// The pale alluvial bar on the opposite bank ends short of the open
// old-trail inlet. The centre of Sweetwater stays clear at every tide.
export const sandbar=[[223,973,976],[235,971,978],[251,970,978],
  [269,972,977.35],[285,970,978.9],[298,967,986],[315,964,982],[331,960,975]];

export function estuaryProfiles() {
  const revetment=terminal.map(([z,l,r,y])=>[[l-3,-2.65,z],[l,y,z],[r,y,z],[r+1.6,Math.min(.12,y),z]]);
  // Add stations at the bends, leaving the two side cuts on the
  // surveyed rows. Sample the creek centre with a cubic through its bends.
  const tide=tidalCreek.flatMap((a,i)=>{
    const b=tidalCreek[i+1];
    if(!b||![2,4,5,7,8,10,11,13].includes(i))return [a];
    const mid=a.map((v,k)=>(v+b[k])*.5);
    mid[2]+=(a[2]+b[2]-tidalCreek[i-1][2]-tidalCreek[i+2][2])/16;
    return [a,mid];
  });
  const mud=tide.map(([z,l,x,r],i)=>{
    const inlet=i===0||i===tide.length-1;
    const radius=Math.min(2.25+Math.sin(z*.11)*.55,(r-x)*.42,(x-l)*.46);
    const mouth=z===707||z===774;
    return [[l,.21],[x-radius,.22],[x,-.94],[x+radius,mouth?-.28:.23],
      [r-1,mouth?-.17:.25],[r+3,-1.1]]
      .map(([u,y])=>[u,inlet?Math.min(-.67,y):y,z]);
  });
  const spit=mole.map(([z,l,r],i)=>{
    const h=i===mole.length-1?-2.2:.94;
    return [[l-1.5,-2.7,z],[l,h,z],[r,h,z],[r+1.4,-2.7,z]];
  });
  const lip=sandbar.map(([x,a,b],i)=>{
    const h=i===0||i===sandbar.length-1?-1.4:.32+.13*Math.cos(x*.22);
    return [[b+1.4,-2.4],[b,h*.42],[(a+b)*.5,h],[a,h*.54],[a-2,-2.9]].map(([z,y])=>[x,y,z]);
  });
  const access=[[797,241,245],[811,241,250],[819,243,255],[825,248.8,258],
    [836,249,262],[842,249,263],[850,249,263]].map(([z,x,r])=>{
    const y=1.15-.35*Math.min(1,Math.max(0,(z-817)/24));
    return [[x-.8,-1.6,z],[x,y,z],[r,y,z],[r+.85,.12,z]];
  });
  return [
    ['quay-approach','Access to Marshlight',access,'#a29985','dirt'],
    ['terminal','National City vehicle terminal',revetment,'#938f82','dirt'],
    ['slough','Paradise tidal creek',mud,'#76704c','grass'],
    ['spit','Marshlight breakwater',spit,'#9e907b','dirt'],
    ['tidal-bar','Sweetwater sand spit',lip,'#cabe99','sand'],
  ];
}

// Renderer-only detail. Both clients use the actual land profiles above.
// Nothing in the channel spawns a collision body or a navigable street.
export function sweetwaterShore(){
  const out=[];
  let seed=23937;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=a=>a[Math.floor(random()*a.length)];
  const tri=(group,detail,a,b,c,color)=>out.push({shape:'triangle',points:[a,b,c],color,detail,group});
  const twig=(x,y,z,d,h,color)=>out.push({shape:'cylinder',position:[x,y+h/2,z],size:[d,h,d],
    yaw:0,group:'planting',color,detail:1});
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const cliff=['#7a7268','#585858','#918874','#a2967f','#6c6761','#646666'];
  const salt=['#647342','#7d7a42','#636637','#595b33','#a09558','#535632'];
  const leaves=['#444f29','#405437','#64733a','#344e35','#506338','#53663c'];
  function tuft(x,y,z,r,h,color,detail=1){
    const angle=random()*Math.PI;
    for(let k=0;k<3;k++){
      const a=angle+Math.PI*k/3;
      const u=r*Math.cos(a),v=r*Math.sin(a);
      tri('marsh',detail,[x-u,y,z-v],[x+u,y,z+v],[x+u*.3,y+h*(.6+random()*.5),z+v*.3],color);
    }
  }
  function shrub(x,y,z,r,h,detail){
    const base=random()*6.28,color=pick(leaves);
    const top=[x+random()*r*.34,y+h,z-r*.1],ring=[];
    for(let i=0;i<6;i++){
      const a=base+i*Math.PI/3,rad=r*(.81+random()*.36);
      ring.push([x+Math.cos(a)*rad,y+h*(.25+.26*random()),z+Math.sin(a)*rad]);
    }
    for(let i=0;i<6;i++){
      const a=ring[i],b=ring[(i+1)%6];
      tri('planting',detail,b,a,top,i<3?color:pick(leaves));
      tri('planting',detail,a,b,[x,y-.2,z],'#35432e');
    }
  }
  function grove(x,y,z,scale){
    twig(x,y,z,.22*scale,2.6*scale,'#675341');
    shrub(x,y+1.55*scale,z,1.26*scale,2.65*scale,1);
    for(let i=0;i<3;i++){
      const a=i*2.094,dx=Math.cos(a)*scale,dz=Math.sin(a)*scale;
      shrub(x+dx*.86,y+1.9*scale,z+.86*dz,.99*scale,(1.21+random())*scale,2);
    }
    shrub(x,y,z,.7*scale,.65*scale,1);
  }
  // A broken band of dark riprap along the waterline. Pin both ends
  // of every run to the rock slope, with paler blocks above high tide.
  function riprap(stations,side){
    for(let i=1;i<stations.length;i++){
      const a=stations[i-1],b=stations[i];
      const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.76);
      for(let j=0;j<n;j++){
        const block=t=>{
          const [x,z,h]=mix(a,b,t);
          return [[x+side*.06,h+.02,z],[x+side*.56,h*.52+.03,z],[x+side*1.16,-.23,z]];
        };
        const f=block(j/n),g=block((j+1)/n);
        for(let k=0;k<2;k++){
          const top=mix(f[k],g[k+1],.38+random()*.26);
          top[0]+=side*(.08+random()*.18);top[1]+=.14+random()*.23;
          const c=pick(cliff);
          for(const [u,v] of [[f[k],g[k]],[g[k],g[k+1]],[g[k+1],f[k+1]],[f[k+1],f[k]]])
            tri('rock',j%3?2:1,u,v,top,c);
        }
      }
    }
  }
  riprap(terminal.slice(1,-1).map(([z,l,,h])=>[l,z,h]),-1);
  for(const side of [-1,1])riprap(mole.slice(0,-1).map(([z,l,r])=>[side===1?r:l,z,.94]),side);
  const mud=estuaryProfiles().find(p=>p[0]==='slough')[2];
  // Sparse salt grass, ochre reeds and a darker intertidal margin follow
  // the two banks. Sample actual cross-sections so the tributaries stay wet.
  for(let i=2;i<mud.length-1;i++)for(const sign of [-1,1]){
    const a=mud[i-1],b=mud[i],k=2+sign;
    if(a[k][1]<0||b[k][1]<0)continue;
    const ledge=row=>mix(row[k],row[2],.205);
    const f=ledge(a),g=ledge(b);
    for(const [u,v,w] of [[a[k],b[k],f],[f,g,b[k]]])
      tri('marsh',0,...[u,v,w].map(([x,y,z])=>[x,y+.013,z]),'#514e32');
    for(let j=0;j<18;j++){
      const t=random(),p=mix(a[k],b[k],t),q=mix(a[k+sign],b[k+sign],t);
      const [x,y,z]=mix(p,q,random()**2*.78);
      if(x<241||x>288||y<.08||z>814&&x<261)continue;
      tuft(x,y-.045,z,.38+random()*.78,.18+random()*.46,pick(salt),j%3===0?1:2);
    }
  }
  for(let z=679;z<792;z+=6+random()*4)grove(238.4,1.15,z,.64+random()*.34);
  for(let z=837;z<890;z+=5+random()*3){
    const x=z<851?264:268;
    grove(x,.39,z,.9+random()*.62);
  }
  for(let i=0;i<50;i++){
    const z=846+random()*43;
    shrub(264+random()*10,.27,z,.4+random()*.9,.6+random()*.8,1);
  }
  for(let i=0;i<46;i++){
    const x=240+random()*50;
    tuft(x,.13,974+random()*2,.38,.23+random()*.23,pick(salt),2);
  }
  return out;
}
