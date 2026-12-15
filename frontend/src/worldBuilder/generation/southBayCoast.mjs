import {terrainPatch} from "../document/terrainGrid.ts";
import {landSurvey} from "./landSurvey.ts";
import {colliderBox} from "./excavation.ts";

const key = "south-bay-coast-";
// The projected route bends with the SR-54 valley. Widths and depths are fictional.
export const sweetwaterChannel = [
  [215,947],[266,947],[340,936],[412,913],[516,844],[638,745],
  [790,643],[950,551],[1120,490],[1300,467],[1500,480],[1660,449],
];
const mix = (a,b,t) => a+(b-a)*t;
function riverZ(x) {
  for (let i=1;i<sweetwaterChannel.length;i++) {
    const [x0,z0]=sweetwaterChannel[i-1], [x1,z1]=sweetwaterChannel[i];
    if (x<=x1) return mix(z0,z1,Math.max(0,(x-x0)/(x1-x0)));
  }
  return sweetwaterChannel.at(-1)[1];
}
function distance(x,z,[ax,az],[bx,bz]) {
  const dx=bx-ax,dz=bz-az;
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
  return Math.hypot(x-ax-dx*t,z-az-dz*t);
}
// Rectangles pin dry quay lips and submerged basins. Their physical bed is
// independent of the non-solid water rectangles used by cameras and vessels.
const basins = [
  {x0:175,x1:248,z0:837,z1:906,depth:-4.9,fade:4},
  {x0:87,x1:145,z0:649,z1:709,depth:-4.9,fade:3},
  {x0:370,x1:566,z0:1518,z1:1782,depth:-2.4,fade:9},
];
const fairways = [
  // Keep the surveyed Coronado bridge landing dry while opening the north
  // and west passages around the compressed North Island headland.
  {a:[-744,331],b:[-737,241],radius:37,depth:-3.5,step:34},
  {a:[-737,241],b:[-525,82],radius:35,depth:-3.5,step:34},
  {a:[-525,82],b:[-367,49],radius:25,depth:-3.5,step:34},
  {a:[-367,49],b:[-118,194],radius:31,depth:-3.5,step:34},
  {a:[-118,194],b:[111,238],radius:37,depth:-3.6,step:34},
  {a:[111,238],b:[189,410],radius:53,depth:-3.6,step:34},
  {a:[116,355],b:[152,632],radius:38,depth:-3.6,step:34},
  {a:[152,632],b:[176,686],radius:28,depth:-3.6,step:34},
  {a:[192,880], b:[215,945], radius:13, depth:-4.9},
  {a:[140,680], b:[201,694], radius:13, depth:-4.9},
  {a:[176,686], b:[214,820], radius:43, depth:-4.2},
  {a:[190,811], b:[224,943], radius:14, depth:-4.9},
];
const overlap = (a,b) => a.x0<=b.x1&&a.x1>=b.x0&&a.z0<=b.z1&&a.z1>=b.z0;
const rect = (x0,x1,z0,z1)=>({x0,x1,z0,z1});
const channelBounds=sweetwaterChannel.slice(1).map(([x,z],i)=>{
  const [a,b]=sweetwaterChannel[i];return rect(a-40,x+40,Math.min(z,b)-45,Math.max(z,b)+45);
});
function fairwayBox(f) {
  const r=f.radius+10;
  return rect(Math.min(f.a[0],f.b[0])-r,Math.max(f.a[0],f.b[0])+r,Math.min(f.a[1],f.b[1])-r,Math.max(f.a[1],f.b[1])+r);
}
function lower(base,gap,depth,fade) {
  return Math.min(base,mix(depth,base,Math.max(0,Math.min(1,gap/fade))));
}
// Retain every surveyed tile ID and its physical native footprint. Add columns
// at channel bends, orient the extra interior rows along the two banks, and
// interpolate the original land triangles wherever no water cut is needed.
function dredge(tile) {
  if (!tile.id.startsWith("binational-land-") || !tile.terrain || tile.yaw) return;
  const g=tile.terrain, p=g.points.map(q=>q.map((v,i)=>v*tile.size[i]+tile.position[i]));
  const x0=p[0][0],x1=p[g.columns-1][0],z0=p[0][2],z1=p.at(-1)[2],limits=rect(x0,x1,z0,z1);
  const boxes=basins.filter(b=>overlap(limits,rect(b.x0-b.fade,b.x1+b.fade,b.z0-b.fade,b.z1+b.fade)));
  const runs=fairways.filter(f=>overlap(limits,fairwayBox(f)));
  const channel=channelBounds.some(b=>overlap(limits,b));
  if (!channel&&!boxes.length&&!runs.length) return;
  const xs=p.slice(0,g.columns).map(t=>t[0]),zs=p.filter((_,i)=>i%g.columns===0).map(t=>t[2]);
  const add=(list,min,max,n)=>{if(n>min+.16&&n<max-.16&&!list.some(v=>Math.abs(v-n)<.16))list.push(n);};
  const X=n=>add(xs,x0,x1,n),Z=n=>add(zs,z0,z1,n);
  if(channel) {
    for(const [x] of sweetwaterChannel)X(x);
    for(const x of [175,185,1680,1695]) X(x);
  }
  for(const b of boxes){
    for(const x of [b.x0-b.fade,b.x0,b.x1,b.x1+b.fade])X(x);
    for(const z of [b.z0-b.fade,b.z0,b.z1,b.z1+b.fade])Z(z);
  }
  for(const f of runs){
    const b=fairwayBox(f);
    const step=f.step??22;
    for(let x=Math.ceil(b.x0/step)*step;x<b.x1;x+=step)X(x);
    for(let z=Math.ceil(b.z0/step)*step;z<b.z1;z+=step)Z(z);
  }
  xs.sort((a,b)=>a-b);zs.sort((a,b)=>a-b);
  const sample=landSurvey([tile]);
  let changed=false;
  const cols=xs.map(x=>{
    const knots=[...zs];
    if(channel){
      const center=riverZ(x);
      // These are z offsets, so allow for the local plan angle of the river.
      const slope=(riverZ(x+.1)-riverZ(x-.1))/.2, spread=Math.sqrt(1+slope*slope);
      for(const d of [-43,-30,-19,19,30,43])knots.push(Math.min(z1-.1,Math.max(z0+.1,center+d*spread)));
    }
    knots.sort((a,b)=>a-b);
    // A row outside this tile rests just inside its boundary. Keep triangles
    // nondegenerate when the moving river crosses a fixed survey row.
    for(let j=1;j<knots.length-1;j++)knots[j]=Math.max(knots[j],knots[j-1]+.06);
    for(let j=knots.length-2;j>0;j--)knots[j]=Math.min(knots[j],knots[j+1]-.06);
    return knots.map(z=>{
      const base=sample(x,z);
      if(base===undefined)throw Error("Missing coastal terrain sample on "+tile.id);
      let height=base;
      for(const b of boxes)height=lower(height,Math.max(b.x0-x,x-b.x1,b.z0-z,z-b.z1),b.depth,b.fade);
      for(const f of runs)height=lower(height,distance(x,z,f.a,f.b)-f.radius-2,f.depth,8);
      if(channel) {
        const d=Math.min(...sweetwaterChannel.slice(1).map((v,i)=>distance(x,z,sweetwaterChannel[i],v)));
        height=lower(height,d-20,-5.2,18);
      }
      if(height<base-.00001)changed=true;
      return [x,height,z];
    });
  });
  if(!changed)return;
  const rows=cols[0].map((_,i)=>cols.map(c=>c[i]));
  return terrainPatch(tile.id,tile.name,rows,tile.color,"terrain-grid",g.surface);
}

function strips(out,id,name,rows,color,surface) {
  let first=0;
  while(first<rows.length-1) {
    let end=first+1;
    for(;end<rows.length;end++) {
      const pts=rows.slice(first,end+1).flat();
      if([0,2].some(k=>Math.max(...pts.map(p=>p[k]))-Math.min(...pts.map(p=>p[k]))>495))break;
    }
    end=Math.max(first+1,end-1);
    out.push(terrainPatch(key+id+"-"+first,name,rows.slice(first,end+1),color,"terrain-grid",surface));
    first=end;
  }
}
// North is decreasing Z. Profiles are in the same compressed world frame
// as the village, bridge, marinas and Palm Avenue, not geographic metres.
// The high spine on Point Loma falls away toward the harbour entrance.
const pointLoma=[
  [24,-1085,-821,10.7],[56,-1070,-805,10.2],[88,-1051,-808,9.2],
  [125,-1046,-794,9.7],[157,-1037,-807,10.1],[178,-1024,-798,9.4],
  [203,-1026,-811,9],[238,-1018,-816,9.6],[285,-1004,-829,8.9],
  [322,-1009,-839,7.7],[356,-1003,-848,8.2],[390,-988,-844,7.4],
  [418,-983,-853,6.5],[456,-968,-858,5.5],[504,-958,-866,4.2],
  [528,-951,-868,3.9],[545,-949,-880,3],[561,-942,-887,1.8],
  [574,-936,-903,1.1],[581,-929,-909,-1.5],
];
// The west end of the airfield projects south of the long, concave ocean
// beach. Use a separate set of north-south sections south of the runway
// so that this beach can double back before turning into the village.
const crown=[
  [74,-472,-446],[80,-500,-402],[91,-525,-359],[99,-552,-320],
  [109,-561,-318],[111,-564,-290],
  [122,-574,-284],[140,-602,-264],[149,-623,-264],[152,-629,-236],
  [169,-647,-230],[177,-655,-204],
  [197,-679,-196],[213,-690,-156],[229,-700,-168],[240,-707,-151],
  [255,-713,-119],[269,-718,-110],[286,-719,-95],[300,-716,-81],
  [316,-713,-73],
];
const beach=[
  [-713,319],[-710,340],[-703,363],[-693,377],[-678,380],[-657,372],
  [-625,362],[-591,354],[-546,349],[-494,347],[-448,350],[-403,357],
  [-365,366],[-330,386],[-293,410],[-259,449],[-227,469],[-195,480],
  [-175,464],[-156,437],[-140,413],[-117,397],[-104,361],[-89,346],[-73,319],
];
// Independent waterlines, with a beach on the ocean side and narrow
// tidal inlets and spits on the bay side. Keep the through road at grade.
const strand=[
  [417,-232,-144],[435,-234,-151],[454,-228,-155],[469,-218,-144],
  [481,-204,-124],[498,-185,-120],[514,-168,-119],[534,-150,-108],
  [551,-138,-101],[568,-128,-89],[580,-120,-79],[600,-109,-65],[620,-98,-53],[640,-84,-24],
  [659,-71,-2],[670,-62,36],[679,-55,80],[692,-44,81],
  [706,-30,73],[717,-19,59],
  [740,1,61],[755,16,73],[773,33,82],[807,60,105],
  [845,82,125],[872,101,141],[903,119,161],[926,132,181],
  [944,143,183],[968,156,193],[999,174,211],[1039,193,236],
  [1076,210,259],[1115,229,271],[1154,247,305],[1173,255,311],
  [1195,264,309],[1234,278,319],[1272,291,335],[1310,302,344],
  [1352,313,359],[1393,321,367],[1435,328,370],[1475,332,381],
  [1516,334,375],[1556,335,373],[1595,335,371],[1646,334,368],
  [1686,331,369],[1724,327,366],[1754,324,373],[1773,323,396],
  [1786,324,434],[1797,326,486],[1807,329,545],[1824,335,567],
  [1851,347,568],[1878,360,559],[1910,371,550],[1950,382,549],
  [1992,398,546],[2035,418,540],[2084,439,541],[2124,467,543],
  [2165,486,639],[2200,499,685],[2235,508,707],[2274,515,731],
  [2304,518,742],[2370,519,757],[2425,523,765],[2474,530,773],
];
// Sections store west/east limits and the position of a sinuous creek
// within each flat. Paradise lies on the driver's right approaching the
// river southbound. Keep the shipping turn and both club basins clear.
const paradise=[
  [635,217,309,.50],[660,216,319,.48],[680,227,327,.46],
  [700,240,335,.35],[720,249,344,.28],[741,255,351,.39],
  [761,259,359,.48],[780,260,369,.42],[796,258,379,.33],
  [810,254,392,.29],[825,249,398,.39],[838,251,406,.50],
  [853,253,410,.46],[867,264,412,.35],[879,295,396,.29],
  [888,315,364,.44],
];
const sweetwater=[
  [987,274,401,.47],[1002,261,453,.42],[1017,254,477,.33],
  [1039,275,493,.28],[1063,310,508,.32],[1081,327,524,.45],
  [1102,351,538,.48],[1121,353,548,.41],[1148,359,560,.34],
  [1179,374,569,.29],[1201,388,584,.33],[1235,412,591,.44],
  [1262,428,597,.52],[1295,445,603,.47],[1330,460,611,.37],
  [1355,479,620,.31],[1383,497,626,.37],[1414,507,623,.44],
  [1443,495,614,.46],[1474,472,597,.39],[1500,436,584,.31],
  [1518,442,566,.38],
];
function tidalFlat(out,id,name,profiles) {
  strips(out,id,name,profiles.map(([z,w,e,t],i)=>{
    const creek=mix(w,e,t),slough=mix(w,e,.77+.05*Math.sin(i));
    return [[w-6,-2.7],[w,.16],[mix(w,creek,.45),.31],[creek-5,.24],
      [creek,i%7===0?-.16:-.62],[creek+6,.27],[mix(creek,slough,.54),.34],
      [slough,i%5<=1?.18:-.35],[mix(slough,e,.58),.27],[e,.15],[e+8,-.8]]
      .map(([x,y])=>[x,i===0||i===profiles.length-1?Math.min(y,-.7):y,z]);
  }),"#778263","grass");
}
function landforms(out) {
  strips(out,"loma","Point Loma headland",pointLoma.map(([z,w,e,h])=>
    [[w-8,-3.5],[w,.2],[mix(w,e,.22),h*.64],[mix(w,e,.64),h],
      [mix(w,e,.89),h*.33],[e,.12],[e+8,-3.5]].map(([x,y])=>[x,Math.min(y,h),z])),
    "#879069","grass");
  const crownRows=crown.map(([z,w,e],i)=>
    [[w-7,-3.5],[w,.16],[w+10,1.15],[(w+e)/2,1.55],[e-10,1.15],[e,.16],[e+7,-3.5]]
      .map(([x,y])=>[x,i?y:Math.min(y,-2.5),z]));
  strips(out,"coronado-west","North Island ocean shore",crownRows.map(row=>row.slice(0,4)),"#989369","grass");
  strips(out,"coronado-east","Coronado harbour shore",crownRows.map(row=>row.slice(3)),"#989369","grass");
  const beachRows=beach.map(([x,z],i)=>{
    const edge=Math.min(1,i,beach.length-1-i), inland=edge*1.39+.16;
    return [[315,inland],[mix(315,z,.55),inland],[mix(315,z,.88),.92*inland],[z,.13],[z+7,-2.8]]
      .map(([d,h])=>[x,Math.min(h,mix(1.55,.88,Math.min(1,Math.max(0,(d-416)/37)))),d]).reverse();
  });
  // Split along the long axis at a common profile to stay within tile limits.
  strips(out,"coronado-beach","Coronado ocean beach",beachRows.slice(0,15),"#989369","grass");
  strips(out,"coronado-village","Coronado village",beachRows.slice(14),"#989369","grass");
  strips(out,"strand","Silver Strand beach and dunes",strand.map(([z,w,e])=>{
    const h=z<1800?.98:.78;
    return [[w-9,-3],[w,.14],[w+9,h*.82],[mix(w,e,.53),h],[e-7,h],[e,.16],[e+6,-2.8]]
      .map(([x,y])=>[x,y,z]);
  }),"#c2b992","sand");
  // Tie the tidal flats to the National City waterfront. Keep the access
  // cut to the tunnel clear near its eastern portal and stop at the river.
  const waterfront=[
    [197,222,378],[233,228,407],[256,244,425],[274,235,440],
    [292,239,460],[303,259,455],[317,261,452],[353,273,519],[374,252,558],[393,264,568],
    [417,246,586],[453,255,592],[467,232,590],[495,230,593],
    [503,260,596],[521,261,595],[525,238,575],[560,233,555],
    [585,248,418],[600,229,429],[626,218,429],[641,218,438],
    [655,241,579],[672,307,582],[715,327,581],[755,347,545],
    [780,357,514],[808,374,483],[832,384,447],[845,394,429],
  ];
  strips(out,"waterfront","National City waterfront",waterfront.map(([z,w,e])=>
    [[w-5,-2.8],[w,.17],[w+10,.48],[mix(w,e,.42),.60],[e-7,.57],[e,-.6]]
      .map(([x,y])=>[x,y,z])),"#989369","grass");
  // Form the banks either side of the existing public tunnel portal.
  const inlet=[
    [555,428,602],[583,418,597],[598,442,604],[601,486,610],
    [604,530,614],[623,530,615],[626,485,608],[632,450,605],
    [646,423,603],[666,428,600],
  ];
  strips(out,"inlet","National City inlet",inlet.map(([z,w,e])=>
    [[w-4,-2.8],[w,.12],[w+6,.51],[e,.55]].map(([x,y])=>[x,y,z])),
    "#989369","grass");
  // A tidal creek reaches the back of the dikes. Keep their foundations
  // and the channel itself below the original service roads.
  const flats=[
    [902,490,526],[928,462,548],[944,448,558],[975,429,576],[1003,431,619],[1066,488,653],
    [1120,524,668],[1180,555,679],[1250,577,689],[1310,595,698],
    [1360,606,709],[1430,594,725],[1480,576,744],[1520,537,755],
    [1570,557,759],[1630,571,773],[1700,575,803],[1741,559,833],
    [1772,549,847],[1790,563,841],[1813,551,823],[1835,538,819],
    [1876,523,802],[1905,514,745],
  ];
  strips(out,"estuary","Chula Vista tidal shore",flats.map(([z,w,e])=>
    [[w-8,-1.3],[w,.14],[w+15,.32],[mix(w,e,.5),.46],[e,.25]]
      .map(([x,y])=>[x,y,z])),"#929769","grass");
  tidalFlat(out,"paradise-marsh","Paradise Marsh",paradise);
  tidalFlat(out,"marsh","Sweetwater tidal marsh",sweetwater);
  // Widen the mouth, then pinch the banks back to the surveyed inland
  // course. Keep the centreline used by the bridges and fairway intact.
  const banks=[];
  for(let i=0;i<sweetwaterChannel.length-1;i++){
    const [x,z]=sweetwaterChannel[i], [u,v]=sweetwaterChannel[i+1];
    banks.push([x,z],[mix(x,u,.5),mix(z,v,.5)]);
  }
  banks.push(sweetwaterChannel.at(-1));
  for(const [suffix,sign] of [["n",-1],["s",1]]){
    const rows=banks.map(([x,z],i)=>{
      const prev=banks[Math.max(0,i-1)],next=banks[Math.min(banks.length-1,i+1)];
      const len=Math.hypot(next[0]-prev[0],next[1]-prev[1]);
      const nx=-(next[1]-prev[1])/len,nz=(next[0]-prev[0])/len;
      const lip=30+Math.max(0,12-3*i)+2.4*Math.sin(i*1.8+sign);
      const shelf=lip+11+4*Math.cos(i*1.4-sign);
      const row=[[18,-5.25],[lip-4,-.6],[lip,.2],[lip+5,.57],[shelf,.32],[shelf+6,-1.1]]
        .map(([d,h])=>[x+sign*d*nx,i===0?Math.min(h,-1.4):h,z+sign*d*nz]);
      return sign<0?row:row.reverse();
    });
    strips(out,"river-bank-"+suffix,"Sweetwater tidal bank",rows,"#858467","grass");
  }
  const bank=(name,x0,x1,z0,z1)=>strips(out,"quay-"+name,"Marina shore",[[[x0,.80,z0],[x1,.80,z0]],[[x0,.80,z1],[x1,.80,z1]]],"#bcae89","sand");
  bank("national",249,316,841,904);bank("strand",79,85,652,709);
}
const saltLines={
  outer:[[530,1822.8],[530,1774],[554,1700],[548,1631],[519,1545],[452,1535],[400,1573],[390,1654],[410,1723],[455,1763],[530,1774]],
  north:[[400,1573],[455,1604],[548,1631]],
  middle:[[390,1654],[468,1665],[548,1631]],
  south:[[410,1723],[473,1705],[554,1700]],
  cross:[[455,1604],[468,1665],[473,1705],[455,1763]]
};
function saltRoads(out){
  for(const [name,line] of Object.entries(saltLines)){
    const rows=line.map(([x,z],i)=>{
      const a=line[Math.max(0,i-1)], b=line[Math.min(line.length-1,i+1)], len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const nx=(b[1]-a[1])/len,nz=-(b[0]-a[0])/len;
      const y=z>1775?mix(1.05,2.25,(z-1775)/(1822.8-1775)):1.05;
      return [[-7,-2.45],[-3.2,y],[3.2,y],[7,-2.45]].map(([d,h])=>[x+nx*d,h,z+nz*d]);
    });
    strips(out,"salt-"+name,"Salt works service causeway",rows,"#a89b82","dirt");
  }
}

// Mutates the normal standalone world's object list before finalization.
// Source meshes remain untouched. The project builder may apply this twice.
export function applySouthBayCoast(layout) {
  if(layout.objects.some(o=>o.id.startsWith(key)))return layout;
  const added=[],wet=layout.objects.filter(o=>o.piece==="coastal-water-visual");
  layout.objects=layout.objects.map(tile=>{
    const rebuilt=dredge(tile);
    if(!rebuilt)return tile;
    const [x,,z]=tile.position,[w,,d]=tile.size;
    if(!wet.some(o=>Math.abs(o.position[0]-x)<=o.size[0]/2 && Math.abs(o.position[2]-z)<=o.size[2]/2)) {
      const water=colliderBox(key+"water-"+tile.id.slice(16),"coastal-water-visual",[x,-.12,z],[w,.12,d],"#286779",0,false);
      water.name="Sweetwater estuary";
      added.push(water);
    }
    return rebuilt;
  });
  landforms(added);saltRoads(added);
  layout.objects.push(...added);
  return layout;
}

// Run after excavation. The old low-resolution peninsula otherwise pokes
// through the new coast. Keep the perimeter samples at the north seam,
// the world tile footprints and any deeper cuts made for the two tunnels.
export function resolveSouthBayFloor(layout) {
  for(const o of layout.objects) {
    if(!/^binational-land-(?:8-3[02]|10-30|12-3[02])$/.test(o.id))continue;
    const g=o.terrain, n=g.columns;
    const base=+o.position[1].toFixed(5), span=+o.size[1].toFixed(5);
    const east=o.id.startsWith("binational-land-12-");
    // Eastern tiles keep all of the tunnel, river and marina breakpoints.
    // The western bed needs only its boundaries and a short shore slope.
    const rows=[];
    for(let i=0;i<g.points.length;i+=n){
      if(!east && i>n && i+n<g.points.length)continue;
      const row=g.points.slice(i,i+n).map(([u,v,w])=>{
        const x=o.position[0]+o.size[0]*u,z=o.position[2]+o.size[2]*w;
        if(east ? x>1||z<203||z>546 : z<25)return [u,v,w];
        const bottom=east?-2.8:-3.6;
        return [u,Math.min(v,(bottom-base)/span),w];
      });
      rows.push(row);
    }
    const points=rows.flat();
    const low=Math.min(...points.map(p=>p[1])),high=Math.max(...points.map(p=>p[1]));
    const height=Math.max(.02,(high-low)*span);
    g.points=points.map(([u,v,w])=>[u,+((v-low)*span/height).toFixed(7),w]);
    o.position[1]=base+low*span;
    o.size[1]=height;
  }
}
