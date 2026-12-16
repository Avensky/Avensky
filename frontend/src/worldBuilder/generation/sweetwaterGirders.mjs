// Shared frame for the physical river piers and the rendered soffits.
// Keep this independent of road and terrain construction for runtime streaming.
export const southBankBikeIdPrefix='south-bay-coast-bike-south-bank-';
export const sweetwaterChannel = [
  [215,947],[266,947],[340,936],[412,913],[516,844],[638,745],
  [790,643],[950,551],[1120,490],[1300,467],[1500,480],[1660,449],
];

export function channelFoot(x,z){
  let best;
  for(let i=1;i<sweetwaterChannel.length;i++){
    const [ax,az]=sweetwaterChannel[i-1],[bx,bz]=sweetwaterChannel[i];
    const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz),t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(length*length)));
    const px=ax+t*dx,pz=az+t*dz,distance=Math.hypot(x-px,z-pz);
    if(!best||distance<best.distance)best={x:px,z:pz,nx:-dz/length,nz:dx/length,distance};
  }
  return best;
}

export const worldRow=(o,p)=>{
  const ang=o.yaw*Math.PI/180,dx=p[0]*o.size[0],dz=p[2]*o.size[2];
  return [o.position[0]+dx*Math.cos(ang)+dz*Math.sin(ang),o.position[1]+p[1]*o.size[1],
    o.position[2]-dx*Math.sin(ang)+dz*Math.cos(ang)];
};
export function *riverSpans(objects, drawDecks=false) {
  // The low south-bank trail continues beyond the original river-radius
  // mask. Render continuous soffits across its underpasses, rather than
  // leaving a thin floating road ribbon where the earthwork is pulled back.
  const bike=[];
  const box=points=>[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[2])),
    Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[2]))];
  for(const o of objects){
    if(!o.id.startsWith(southBankBikeIdPrefix)||!o.solid||o.terrain?.columns!==2)continue;
    const pts=o.terrain.points.map(p=>worldRow(o,p));
    for(let i=0;i+3<pts.length;i+=2)bike.push(box(pts.slice(i,i+4)));
  }
  for(const o of objects){
    if(!/^south-bay-(?:i5-(?:south|north)|ramp-i5-sr54|ramp-i5-e-street|ramp-sr54-(?:e-street|i5-landing)|ramp-e-street-signal|sr54-(?:west|east)|e-street-to-i5-north)-/.test(o.id)||o.terrain?.columns!==2)continue;
    if(Math.abs(o.position[0]-380)>o.size[0]/2+210||Math.abs(o.position[2]-1000)>o.size[2]/2+254)continue;
    const pts=o.terrain.points.map(p=>worldRow(o,p)),main=/^south-bay-i5-(north|south)-/.exec(o.id);
    for(let i=0;i+3<pts.length;i+=2){
      const [a,b,c,d]=pts.slice(i,i+4),mid=(l,r)=>l.map((v,j)=>(v+r[j])/2);
      const p=mid(a,b),q=mid(c,d),m=mid(p,q),foot=channelFoot(m[0],m[2]);
      // The return also spans the marsh, the I-5 exit and I-5 itself.
      // Carry the rising E Street slab past its last bent on the dry side.
      const flyover=/^south-bay-ramp-i5-sr54-[24]-/.test(o.id)&&m[1]>9 ||
        (o.id.startsWith('south-bay-ramp-sr54-i5-landing-')&&m[2]<1107);
      const exit=/^south-bay-ramp-(?:i5-e-street|sr54-e-street|e-street-signal)-/.test(o.id);
      if(o.id.startsWith('south-bay-ramp-sr54-e-street-')){
        // Keep the existing placement of physical bents. The visible beam
        // ends at the embankment and resumes over the inlet and bikeway.
        if(drawDecks ? (p[2]>1031 && q[2]<1113) || p[2]>1162 : p[2]<1046 || p[2]>1125)continue;
      }else if(exit && p[2]>1125 && !o.id.startsWith('south-bay-ramp-e-street-signal-'))continue;
      const deck=box([a,b,c,d]),bikeCrossing=bike.some(t=>deck[0]<t[2]+6&&deck[2]>t[0]-6&&
        deck[1]<t[3]+6&&deck[3]>t[1]-6);
      if(foot.distance>56&&!flyover&&!exit&&!bikeCrossing)continue;
      const length=Math.hypot(q[0]-p[0],q[2]-p[2]);if(length<.3)continue; // Skip 15 cm joint caps only.
      const width=(Math.hypot(a[0]-b[0],a[2]-b[2])+Math.hypot(c[0]-d[0],c[2]-d[2]))/2;
      const yaw=Math.atan2(p[2]-q[2],q[0]-p[0])*180/Math.PI,h=1.65;

      yield {o,i,p,q,m,foot,main,length,width,yaw,h,bikeCrossing};
    }
  }
}

// A span follows its loaded road owner. Old editor saves may already include
// some or all of the explicit soffits. Deduplicate those by their original ID.
export function withSweetwaterGirders(objects) {
  const spans=[];
  const authored=new Set(objects.filter(o=>o.id.startsWith('south-bay-river-girder-')).map(o=>o.id));
  for (const {o,i,p,q,m,length,width,yaw,h} of riverSpans(objects,true)) {
    const id='south-bay-river-girder-'+o.id.slice(10)+'-'+i;
    if(authored.has(id))continue;
    const rise=(q[1]-p[1])/h;
    spans.push({id,name:'Sweetwater river deck girders',piece:'river-structure',
      position:[m[0],m[1]-.19,m[2]],size:[length,h,width],yaw,color:'#aaaca8',solid:false,locked:false,
      parts:[{shape:'box',position:[0,-.10,0],size:[1,.20,.998],color:'#b6b7b0',solid:false,
        ...(rise?{rise}:{})}]});
  }
  return spans.length?[...objects,...spans]:objects;
}

