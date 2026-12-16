import {estuaryProfiles} from "./sweetwaterShore.mjs";
import {mosaicProfiles} from "./sweetwaterMosaic.mjs";
import {terrainPatch} from "../document/terrainGrid.ts";
import {waterfrontLaunch} from "./southBayLaunch.mjs";
import {landSurvey} from "./landSurvey.ts";
import {colliderBox} from "./excavation.ts";

const key = "south-bay-coast-";
// The projected route bends with the SR-54 valley. Widths and depths are fictional.
import {sweetwaterChannel} from './sweetwaterGirders.mjs';
import {southBankBikeObjects} from './sweetwaterBikeway.mjs';
import {strandX, strandTrack, slips, strandClub} from './strandPlan.mjs';
import {strandHomeBlocks} from './strandHomes.mjs';
export {sweetwaterChannel};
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
// Each station reserves dry shoulders on both sides of the fitted road.
// The western beach bends continuously into Imperial Beach. The eastern
// waterline steps around the sailing club, parks and Cays access spine.
const strand=[
  [417,-232,-144],[447,-234,-151],[477,-237,-158],[500,-241,-169],
  [519,-245,-180],[562,-254,-181],[605,-258,-188],[630,-261,-184],
  [650,-265,-161],[661,-266,-106],[696,-265,-103],[713,-261,-122],
  [730,-257,-153],[755,-251,-175],[795,-242,-159],[834,-233,-163],
  [878,-221,-149],[903,-217,-132],[925,-214,-92],[947,-211,-77],
  [974,-206,-82],[1016,-199,-76],[1031,-198,-90],[1046,-196,-114],
  [1071,-191,-111],[1104,-187,-83],[1132,-182,-94],[1156,-181,-61],
  [1181,-177,-16],[1193,-175,26],[1205,-172,29],[1289,-166,29],
  [1390,-151,29],[1474,-115,29],[1491,-103,8],[1514,-87,5],
  [1560,-52,47],[1600,-18,94],[1650,36,165],[1700,105,256],
  [1745,176,349],[1767,216,367],[1786,250,434],[1797,269,486],
  [1807,285,545],[1824,309,567],
  [1851,347,568],[1878,360,559],[1910,371,550],[1950,382,549],
  [1992,398,546],[2035,418,540],[2084,439,541],[2124,467,543],
  [2165,486,639],[2200,499,685],[2235,508,707],[2274,515,731],
  [2304,518,742],[2370,519,757],[2425,523,765],[2474,530,773],
];
// Each row defines Z, the west/east shores and the main creek's
// fractional position. An inlet drops the bayward bank into the creek.
// A fork connects the secondary slough. Keep the shipping turn and slips wet.
// Hold the tidal flats inside the highway edge so the bay extends under
// the western ramps. Keep the quay and bike paths on separate supports.
const paradise=[
  [631,281,308,.47],[649,284,312,.45],[662,283,318,.38],
  [671,282,323,.33,"inlet"],[679,285,327,.32],[689,286,330,.34],
  [700,283,335,.42],[711,285,338,.45],[722,289,344,.39],
  [733,292,348,.32,"fork"],[741,290,351,.30],[750,287,355,.31],
  [759,286,358,.37,"inlet"],[769,288,365,.44],[780,291,369,.42],
  [789,294,373,.34],[796,291,379,.28],[806,288,387,.25],
  [814,285,392,.29,"inlet"],[824,286,396,.33],[833,290,402,.42],
  [845,296,408,.47,"fork"],[856,298,414,.42],[868,295,407,.34],
  [880,296,394,.26],[893,304,380,.32],[907,313,374,.37],
];
const sweetwater=[
  [955,390,433,.41],[965,370,434,.44],[979,343,436,.47],[988,335,439,.53],
  [1000,333,451,.47],[1012,337,467,.37],[1023,344,473,.29,"inlet"],
  [1034,343,490,.26],[1049,342,501,.27],[1062,347,509,.33],
  [1076,355,520,.45],[1085,365,525,.48,"fork"],[1095,369,531,.46],
  [1107,364,539,.41],[1120,367,548,.34],[1131,378,551,.27],
  [1141,381,557,.24,"inlet"],[1155,383,563,.28],[1173,387,568,.38],
  [1192,397,578,.42],[1213,408,586,.37],[1224,420,590,.28,"fork"],
  [1238,420,592,.28],[1255,428,595,.36],[1270,439,598,.41],
  [1287,475,601,.38,"inlet"],[1302,468,605,.32],[1319,458,610,.25],
  [1336,479,614,.29],[1355,496,620,.39],[1372,512,624,.45],
  [1388,508,626,.48,"fork"],[1402,507,624,.43],
  [1430,529,619,.29],[1443,534,614,.24],[1454,541,608,.27,"inlet"],
  [1478,561,593,.39],[1493,574,601,.48],
];
function tidalFlat(out,id,name,profiles) {
  strips(out,id,name,profiles.map(([z,w,e,t,cut],i)=>{
    const creek=mix(w,e,t),slough=mix(w,e,.71+.075*Math.sin(z*.045));
    const mouth=cut==="inlet",fork=cut==="fork";
    // A narrow inland remnant must still fit both creek banks in order.
    const rim=mouth?-.36:.19;
    const channel=Math.min(3.4+1.3*Math.cos(z*.082),.42*(creek-w),.4*(slough-creek));
    const bend=Math.max(0,Math.min(1,(z-640)/30,(1518-z)/30,(Math.abs(z-947)-55)/44));
    return [[w-6,-2.7],[w,rim],
      [creek-channel,mouth?-.28:.24],[creek,-.62],[creek+channel,fork?-.19:.27],
      [slough,fork?-.50:.09+.25*Math.sin(z*.053)],
      [mix(slough,e,.45),.30],[e,-.45]]
      .map(([x,y])=>[x,i===0||i===profiles.length-1?Math.min(y,-.6):y,z+4.8*bend*Math.sin(.066*x+.028*z)]);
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
    const h=z<1800?.99:.78;
    return [[w-8,-3],[w,.1],[w+13,h],[e-4,h],[e,.16],[e+4,-3.2]]
      .map(([x,y])=>[x,y,z]);
  }),"#c2b992","sand");
  // Tie the tidal flats to the National City waterfront. Keep the access
  // cut to the tunnel clear near its eastern portal and stop at the river.
  const waterfront=[
    [197,222,378],[233,228,407],[256,244,425],[274,235,440],
    [292,239,460],[303,259,455],[317,261,452],[353,273,519],[374,252,558],[393,264,568],
    [417,246,586],[453,255,592],[467,232,590],[495,230,593],
    [503,260,596],[521,261,595],[525,238,575],[560,233,555],
    [585,242,438],[594,236,435],[602,228,424],[615,222,415],[625,221,421],[638,222,438],
    [647,228,540],[651,268,579],[668,306,582],[686,318,593],[716,331,584],[755,348,548],
    [780,357,529],[809,374,495],[832,392,467],[853,398,437],[864,407,420],
  ];
  strips(out,"waterfront","National City waterfront",waterfront.map(([z,w,e])=>
    [[w-5,-2.8],[w,.17],[w+10,.48],[mix(w,e,.42),.60],[e-7,.57],[e,-.6]]
      .map(([x,y])=>[x,y,z])),"#989369","grass");
  // Form the banks either side of the existing public tunnel portal.
  const inlet=[
    [555,428,602],[580,412,597],[591,420,601],[598,438,605],[601,472,610],
    [604,525,614],[623,525,615],[625,485,608],[629,445,605],[635,427,603],
    [646,423,603],[666,428,600],
  ];
  strips(out,"inlet","National City inlet",inlet.map(([z,w,e])=>
    [[w-4,-2.8],[w,.12],[w+6,.51],[e,.55]].map(([x,y])=>[x,y,z])),
    "#989369","grass");
  // A tidal creek reaches the back of the dikes. Keep their foundations
  // and the channel itself below the original service roads.
  const flats=[
    [895,511,534],[914,478,546],[931,452,562],[955,431,581],[975,423,598],[1003,431,619],[1066,488,653],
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
    strips(out,"river-bank-"+suffix,"Sweetwater tidal bank",rows,"#858467","grass");
  }
  const bank=(name,x0,x1,z0,z1)=>strips(out,"quay-"+name,"Marina shore",[[[x0,.80,z0],[x1,.80,z0]],[[x0,.80,z1],[x1,.80,z1]]],"#bcae89","sand");
  // Keep the straight mooring face, then taper the landward side back
  // into the marsh. A large rectangular pad here covered a tidal arm.
  const shore=[[832,255,262],[842,249,273],[856,249,282],
    [874,249,279],[891,249,288],[898,250,301],[905,269,311],[911,290,301]];
  strips(out,"quay-national","Marshlight quay and tidal margin",shore.map(([z,w,e],i)=>
    [[w,.8],[Math.min(w+12,e-3),.8],[e,.16],[e+6,-.5]]
      .map(([x,h])=>[x,i===0||i===shore.length-1?-.65:h,z])),"#bcae89","sand");
  bank("strand",strandClub.x-8,strandClub.x,652,709);
  // The river cuts through a broad dry bench. Keep the openings under
  // the bridges, but close the old tidal seams between the rail and road
  // embankments. The west toe stays inland of the launch and bike bridge.
  for(const [side,stations] of [
    ['north',[[746,312,359],[758,312,365],[815,317,386],[850,326,397],[862,333,397],[869,341,397]]],
    ['south',[[947,369,437],[958,351,440],[982,340,460],[1060,346,500],
      [1124,364,513],[1215,413,533],[1240,425,543]]],
  ]){
    const rows=stations.map(([z,l,r],i)=>{
      const h=!i||i===stations.length-1?-1.5:.58;
      return [[l-7,-1.8,z],[l,h,z],[r,h,z],[r+7,-1.8,z]];
    });
    strips(out,'rail-bench-'+side,'Sweetwater rail terrace',rows,'#908c61','grass');
  }
  for(const profile of [...estuaryProfiles(),...mosaicProfiles()])strips(out,...profile);
}
// Two-column concrete surfaces stay out of the motor traffic graph. The
// river path meets the east side of the I-5 path on a short level landing.
function bikeways(out,existing){
  const half=1.85,tee=[276,3.1,841];
  const [x,y,z]=tee;
  const bay=[
    [264,.54,618],[262,.9,649],[254,1,674],[244,1,705],[242,1,728],
    [244,1,752],[260,1.2,780],[272,1.9,800],[x,2.75,828],
    [x,y,z-half],[x,y,z+half],[x,3.65,856],[281,4.8,881],
    // Clear both support columns on the bay side of the river span.
    [284,6.16,912],[286,6.3,948],[289.4,6.12,964],[297,5.06,992],
    [302,3.9,1020],[304,3.2,1044],[302,2.35,1070],[300,1.28,1110],
    // Skirt the foot of the exit hill, below the SR-54 W branch, then
    // bend back to the shore beneath E Street beyond the merge.
    [316,1,1150],[341,1,1187],[353,1,1211],[357,1,1232],[366,1,1250],[381,1,1269],[397,1.03,1297]
  ];
  const river=[
    [x+half,y,z],[287,3,z],[307,2.2,851],[328,1.3,871],[354,1,884],
    [389,1,874],[406,1,868],[428,1,856],[460,1,835],[492,1,814],
    [518,.91,793],[529,.58,784]
  ];
  let span=0;
  function path(id,name,line){
    const rows=line.map(([x,y,z],i)=>{
      const a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)];
      const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
      return [-half,half].map(d=>[x+d*dz/len,y,z-d*dx/len]);
    });
    strips(out,id,name,rows,"#bbb9ac","firm");
    for(let i=1;i<line.length;i++){
      const [x,y,z]=line[i-1],[u,v,w]=line[i];
      const angle=Math.atan2(z-w,u-x)*180/Math.PI,length=Math.hypot(u-x,w-z);
      // Box positions are measured from their base. Keep the upper face
      // 5 cm below the riding surface, including at the level junction.
      const slab=colliderBox(key+'cycle-slab-'+(++span),'river-structure',[(x+u)/2,(y+v)/2-.45,(z+w)/2],
        [length+.12,.40,3.58],'#98978e',angle,false);
      slab.name='Cycleway · concrete edge';
      slab.parts[0].rise=(v-y)/slab.size[1];
      out.push(slab);
      // One clear span across the boat channel. Seat the slab on land at
      // each end and avoid stacking supports around the short junction.
      if(i===line.length-1||length<13||Math.abs(w-riverZ(u))<18)continue;
      const bent=colliderBox(key+'cycle-bent-'+span,'bridge-support',[u,-5.4,w],
        [1,5.4+v-.24,2.65],'#9a988d',angle);
      bent.name='Cycleway · pier';
      out.push(bent);
    }
    return rows;
  }
  const bayRows=path("bike-i5","Bayside bike path · I-5",bay);
  path("bike-sr54","River bike path · SR-54",river);
  out.push(...southBankBikeObjects(bayRows,[...existing,...out]));
}

function strandDistrict(out){
  // The old south end stood on the misplaced peninsula. Land the
  // bikeway on the mainland beside H Street, clear of the freeway ramp.
  strips(out,'cycle-meadow','Bayside Bikeway landing',[
    [1268,379,400],[1286,377,405],[1302,382,405],[1317,397,409]
  ].map(([z,l,r])=>[[l-4,-2,z],[l,.96,z],[r,.96,z],[r+3,-2,z]]),'#959467','grass');
  // The path has its own collision ribbon. It never enters the car graph.
  const track=strandTrack().map(([x,y,z,nx,nz])=>
    [-1.9,1.9].map(k=>[x+k*nx,y,z+k*nz]));
  strips(out,'bayshore','Bayshore Bikeway',track,'#9e9786','firm');
  const lawn=(id,x0,x1,z0,z1)=>{
    strips(out,id,'Silver Strand park',[[x0,z0],[x0,z1]].map(([x,z])=>
      [[x,1.04,z],[x1,1.04,z]]),'#799254','grass');
  };
  lawn('strand-park',-81,4,1202,1382);
  lawn('strand-picnic',-149,-89,935,1026);
  const street=(name,line,width)=>{
    const rows=line.map(([x,z,y=1.10],i)=>{
      const a=line[Math.max(0,i-1)],b=line[Math.min(i+1,line.length-1)];
      const dx=b[0]-a[0],dz=b[1]-a[1],k=width*.5/Math.hypot(dx,dz);
      return [[x+dz*k,y,z-dx*k],[x-dz*k,y,z+dx*k]];
    });
    const road=terrainPatch(key+'cays-'+name,'Coronado Cays · '+name,rows,'#696968','terrain-grid','firm');
    road.terrain.traffic='two-way';
    out.push(road);
  };
  // Duplicate junction centres support genuine turns onto the spine.
  street('causeway',[[strandX(1199),1199,1.2],[-116,1199,1.145],[-81,1199],[-1,1199],[17,1199]],8);
  street('spine',[1199,...slips,1471].map(z=>[17,z]),8);
  for(const [i,z] of slips.entries()){
    const strip=[-32.5,-31,31,32.5].map(d=>
      [21,25,139,140.5].map(x=>[x,Math.abs(d)>31||x>139?-3.6:1.04,z+d]));
    strips(out,'cay-'+i,'Coronado Cays · residential peninsula',strip,'#b8ab86','dirt');
    street('quay-'+i,[[17,z],[30,z],[68,z],[104,z],[134,z]],7);
  }
  // Keep the simple collision volumes inside the architectural shells.
  for(const [i,{x,z,width,depth,height,yaw}] of strandHomeBlocks().entries()){
    const home=colliderBox(key+'villa-'+i,'parcel-foundation',[x,1.04,z],
      [width-.22,height-.15,depth-.22],'#cdbca3',yaw*180/Math.PI);
    home.name='Coronado Cays · house '+(i+1);
    out.push(home);
  }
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
  landforms(added);saltRoads(added);bikeways(added,layout.objects);strandDistrict(added);
  waterfrontLaunch(added,layout.objects);
  layout.objects.push(...added);
  return layout;
}

// Run after excavation. The old low-resolution peninsula otherwise pokes
// through the new coast. Keep the perimeter samples at the north seam,
// the world tile footprints and any deeper cuts made for the two tunnels.
export function resolveSouthBayFloor(layout) {
  // Restore the embankment over the deep tunnel roof after excavation.
  // The road lies fourteen metres beneath this path's northern landing.
  if(!layout.objects.some(o=>o.id===key+'cycle-bank-0')){
    strips(layout.objects,'cycle-bank','Bayside Bikeway north bank',[
      [590,248,266],[611,245,267],[625,248,270],[645,258,273]
    ].map(([z,l,r])=>[[l-2,-2,z],[l,.48,z],[r,.50,z],[r+3,-2,z]]),'#929261','grass');
  }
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
    // Remove redundant offshore columns only where all three profiles
    // are submerged, no bore is present and the interpolated bed changes
    // by at most 25 cm. This leaves room for the branching creek banks.
    if(o.id==="binational-land-12-30"){
      for(let i=n-2;i>0;i--){
        const redundant=rows.every(row=>{
          const [a,b,c]=row.slice(i-1,i+2);
          if([a,b,c].some(p=>base+p[1]*span>-.30||base+p[1]*span< -4))return false;
          const t=(b[0]-a[0])/(c[0]-a[0]);
          return Math.abs(mix(a[1],c[1],t)-b[1])*span<=.25;
        });
        if(redundant){
          for(const row of rows)row.splice(i,1);
          i--;
        }
      }
      g.columns=rows[0].length;
    }
    const points=rows.flat();
    const low=Math.min(...points.map(p=>p[1])),high=Math.max(...points.map(p=>p[1]));
    const height=Math.max(.02,(high-low)*span);
    g.points=points.map(([u,v,w])=>[u,+((v-low)*span/height).toFixed(7),w]);
    o.position[1]=base+low*span;
    o.size[1]=height;
  }
}

