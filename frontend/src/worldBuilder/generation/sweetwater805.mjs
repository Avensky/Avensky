// The existing I-805 carriageways and the two new SR-54 banks have
// independent grades. Keep the eight directional ramp IDs and sockets.
// Controls below use x, deck height, z in the shared regional game frame.
const paths={
  1:[[834,6.6,871],[864,9.7,817],[898,12.6,755],[917,14.4,683],[934,16.9,641]],
  2:[[733,13.9,610],[736,16,561],[748,17.2,539],[771,19,528],[794,19.2,534],[798,19.8,551],[784,20.5,571]],
  3:[[732,10.84,774],[731,11,798],[704,14.2,847],[662,17.7,871],[636,19,853],[650,19.6,826],[667,19.6,808]],
  4:[[660,10.57,465],[620,13.3,512],[571,17.2,565],[516,21.4,626],[493,23.7,683],[481,24.5,737],[484,22,782]],
  5:[[849,19.2,699],[873,17.1,724],[865,14.7,763],[829,12.6,787],[778,10.9,773]],
  6:[[577,19.8,886],[631,18.7,891],[721,12.6,895],[782,8,918]],
  7:[[866,16.5,510],[816,15.6,499],[768,14.2,512],[743,13.1,510],[722,11.3,489],[718,9.97,456]],
  8:[[593,21.1,686],[558,19,651],[585,16.9,604],[634,14.9,586],[674,13.3,606]],
};
export function fitSweetwater805(road,a,b,sample,ribbon,updates,byId){
  const i=Number(road.id.at(-1));
  const route=sample([a.point,...paths[i],b.point],a.axis,b.axis,8);
  const built=ribbon(road,route,a.axis,b.axis,1);
  const [start,end]=[
    [],['i805-north-6','sr54-east-5'],['i805-north-8','sr54-west-4'],
    ['i805-south-5','sr54-east-3'],['i805-south-3','sr54-west-7'],
    ['sr54-east-5','i805-north-6'],['sr54-east-2','i805-south-6'],
    ['sr54-west-4','i805-north-8'],['sr54-west-6','i805-south-3'],
  ][i];
  const rows=built.rows;
  const low=rows.map(()=>-Infinity),high=rows.map(()=>Infinity);
  // Align cross sections through the shared asphalt so each ramp begins
  // and ends on the receiving deck, then limit grades between both locks.
  function mouth(id,reverse){
    const main=(updates.get(id)??byId.get(id)).rows;
    const indices=rows.map((_,k)=>k);
    if(reverse)indices.reverse();
    for(const k of indices){
      const p=rows[k];
      let q,gap=Infinity;
      for(let j=1;j<main.length;j++){
        const a=main[j-1],b=main[j],dx=b[0]-a[0],dz=b[2]-a[2];
        const t=Math.min(1,Math.max(0,((p[0]-a[0])*dx+(p[2]-a[2])*dz)/(dx*dx+dz*dz)));
        const d=Math.hypot(p[0]-a[0]-dx*t,p[2]-a[2]-dz*t);
        if(d<gap){gap=d;q=a.map((n,k)=>n+t*(b[k]-n));}
      }
      if(gap>q[7]+p[6]+(i===4?5.3:3.75)||p[3]*q[3]+p[4]*q[4]<.48)break;
      const len=Math.hypot(q[3],q[4]);
      if(k>1&&k<rows.length-2){p[3]=q[3]/len;p[4]=q[4]/len;}
      // The southbound loop follows a short common strip with the
      // Sweetwater entrance before crossing it. Share their small camber.
      const blend=i===3&&id===start?Math.min(.045,Math.max(0,(p[2]-754)*.004),Math.max(0,(802-p[2])*.002)):0;
      low[k]=high[k]=q[1]+blend;
    }
  }
  mouth(start,false);
  mouth(end,true);
  const step=rows.map((r,j)=>j?.079*(r[5]-rows[j-1][5]):0);
  for(let j=1;j<rows.length;j++){
    low[j]=Math.max(low[j],low[j-1]-step[j]);high[j]=Math.min(high[j],high[j-1]+step[j]);
  }
  for(let j=rows.length-1;j>=0;j--){
    const r=rows[j];
    if(j<rows.length-1){low[j]=Math.max(low[j],rows[j+1][1]-step[j+1]);high[j]=Math.min(high[j],rows[j+1][1]+step[j+1]);}
    if(low[j]>high[j]+1e-6)throw Error('I-805 grade conflict on '+road.id+' row '+j);
    r[1]=Math.max(low[j],Math.min(high[j],r[1]));
  }
  built.points=rows.slice(1,-1).map(r=>r.slice(0,3));
  return built;
}
