import { westShift } from "../src/worldBuilder/roads/palmWest.ts";
import assert from "node:assert/strict";
import test from "node:test";
import medians from "../../avenlab-server/src/world/palmMedians.json" with { type:"json" };
import west from "../../avenlab-server/src/world/palmWest.json" with { type:"json" };
import { intersectionMedians, pocketFactor, fitTurnPockets } from "../src/worldBuilder/roads/intersectionMedian.ts";
import { buildPalmMedians, palmDivider, palmPocket, palmOpenings } from "../src/worldBuilder/roads/palmMedians.ts";
import { avenueGrade, avenueLanes, samplePalm } from "../src/world/palmAvenue.ts";
import { palmMedians } from "../src/world/palmMedians.ts";
import { saturnApproaches } from "../src/world/palmSaturnSignals.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { westSection } from "../src/world/palmWestSurface.ts";

test("Median builder merges openings, omits short remnants, follows grade and tapers only the approaching side",()=>{
  const spec={
    from:0,to:100,riser:.16,limits:()=>[-3,3],grade:(x,z)=>1+.03*x-.02*z,
    openings:[{x:32,half:6},{x:20,half:9},{x:90,half:5},{x:0,half:2}],
  };
  const beds=intersectionMedians(spec);
  assert.deepEqual(beds.map(b=>[b[0][0],b.at(-1)[0]]),[[2,11],[38,85]]);
  for(const bed of beds) {
    for(const row of [bed[0],bed.at(-1)]) assert.ok(Math.abs(row[4]-row[2]-.4)<.001);
    for(const [x,y,n,h,s] of bed) {
      assert.ok(Math.abs(y-spec.grade(x,n)-.16)<.001);
      assert.ok(Math.abs(h-spec.grade(x,s)-.16)<.001);
    }
  }
  const turn=[{x:100,half:8,pocket:47}];
  for(const dir of [-1,1]) {
    assert.equal(pocketFactor(turn,100-dir*48,dir),0);
    assert.equal(pocketFactor(turn,100-dir*40.5,dir),.5);
    assert.equal(pocketFactor(turn,100-dir*20,dir),1);
    assert.equal(pocketFactor(turn,100+dir*20,dir),0);
  }
  for(const bad of [{from:100},{riser:0},{openings:[{x:5,half:0}]},
    {limits:()=>[1,1.2]},{grade:()=>NaN}])
    assert.throws(()=>intersectionMedians({...spec,...bad}));
});

test("The median bake matches road edges, crosswalk openings and both BRZ axles through the beach turn",()=>{
  assert.deepEqual(buildPalmMedians(),medians);
  const {beds}=medians;
  assert.ok(beds.some(b=>b[0][0]>6515));
  for(const {x,half} of [...west.junctions,{x:4301,half:22.6}]) {
    if(x===6171 || x===6372) {
      assert.ok(beds.some(b=>b[0][0]<x-half && b.at(-1)[0]>x+half));
      continue;
    }
    for(const bed of beds)
      assert.ok(bed.at(-1)[0]<=x-half-6.399 || bed[0][0]>=x+half+6.399);
  }
  for(const bed of beds) for(const [x,y,n,h,s] of bed) {
    assert.ok(Math.fround(n)<Math.fround(s));
    const [,level,c,,,,,slope]=westSection(x);
    const {mn,ms}=avenueLanes(x);
    const left=x<6515?palmDivider(x,c,-1):mn;
    const right=x<6515?palmDivider(x,c,1):ms;
    assert.ok(n>=left-.001 && s<=right+.001,"median in lane at "+x);
    for(const [z,top] of [[n,y],[s,h]]) {
      const ground=x<6515?level-Math.abs(c-z)*slope:avenueGrade(x,z);
      assert.ok(Math.abs(top-ground-.14)<.001);
    }
  }
  for(const path of Object.values(west.routes)) for(let i=1;i<path.length;i++) {
    const [x,,z]=path[i-1],[u,,v]=path[i],length=Math.hypot(u-x,v-z);
    for(let t=0;t<=length;t+=.4) for(const axle of [-1.3,1.3]) for(const side of [-.82,.82]) {
      const a=x+((u-x)*(t+axle)-(v-z)*side)/length;
      const b=z+((v-z)*(t+axle)+(u-x)*side)/length;
      const bed=beds.find(r=>r[0][0]<=a && r.at(-1)[0]>=a);
      if(!bed) continue;
      const [,,n,,s]=samplePalm(bed,a);
      assert.ok(b<n-.15 || b>s+.15,"tire touches median at "+a);
    }
  }
});

test("Median plants repeat deterministically and every root sits on its raised bed",t=>{
  const a=palmMedians(),b=palmMedians();
  t.after(()=>[...a,...b].forEach(({geometry})=>geometry.dispose()));
  const plants=plantPlacements(a);
  // Probe the actual rendered soil, without counting the trunk triangles
  // in the plant brush's separate material batch as a supporting face.
  const soil=a.find(({layer})=>layer===13).geometry.getAttribute("position");
  const p=i=>[soil.getX(i),soil.getY(i),soil.getZ(i)],faces=[];
  for(let i=0;i<soil.count;i+=3) faces.push([p(i),p(i+1),p(i+2)]);
  assert.deepEqual(plants,plantPlacements(b));
  assert.deepEqual(new Set(plants.map(p=>p.kind)),new Set(["palm","flower","bush","agave"]));
  for(const {x,y,z,kind,radius} of plants) {
    const bed=medians.beds.find(r=>x>=r[0][0]+9 && x<=r.at(-1)[0]-9);
    assert.ok(bed,"unsupported planting at "+x);
    const [,a,n,b,s]=samplePalm(bed,x);
    assert.ok(z-radius>n && z+radius<s,"plant overhang at "+x);
    assert.ok(Math.abs(y-(a+(b-a)*(z-n)/(s-n)))<.001);
    assert.ok(Math.abs(y-elevation(faces,x,z))<.001,"root off rendered bed at "+x);
    if(kind==="palm") {
      assert.ok(s-n>5.8);
      assert.ok(x>=bed[0][0]+21 && x<=bed.at(-1)[0]-21);
    }
  }
});

test("A short block bounds opposing pockets and the missing arm never grants a turn",()=>{
  const cross=(x,north=40)=>({x,half:7,north,south:40,turnBay:true});
  const twoWay={forward:3,backward:3};
  const fitted=fitTurnPockets([cross(80),cross(0),cross(140,0)],twoWay,47,6.4);
  assert.deepEqual(fitted.map(j=>[j.forward,j.backward]),[[47,40],[40,0],[0,47]]);
  const oneWay=fitTurnPockets([cross(0)],{forward:0,backward:2},47,6.4);
  assert.equal(pocketFactor(oneWay,-18,1),0);
  assert.equal(pocketFactor(oneWay,18,-1),1);
});

test("Palm uses a bare Saturn-width return, full turn lane and direction-specific T approaches",t=>{
  const layers=palmMedians(),plants=plantPlacements(layers);
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const site=x=>medians.beds.findIndex(rows=>rows[0][0]<=x && x<=rows.at(-1)[0]);
  let lefts=0;
  for(const j of west.junctions)for(const d of [-1,1]) {
    if(j.name==="Saturn" && d<0)continue; // Separate I-5 double left.
    const earlyWest=d===-1 && ["10th","12th"].includes(j.name);
    const enabled=earlyWest || (!j.rightOnly && j.name!=="Thermal" && j.half>=7 && (d<0?j.south:j.north)>0);
    const x=j.x-d*24, [,,c]=westSection(x);
    assert.equal(palmPocket(x,d),Number(enabled),j.name+" "+d);
    if(!enabled)continue;
    lefts++;
    const bed=site(x),rows=medians.beds[bed];
    const [,,n,,s]=samplePalm(rows,x);
    const thin=d===-1 && ["13th","16th"].includes(j.name);
    const reach=palmOpenings.find(o=>o.x===j.x)[d<0?"backward":"forward"];
    assert.ok(Math.abs(s-n-(thin ? .55 : .75))<.001,j.name+" curb width");
    const inside=c+d*(3.3+(d<0?westShift(x):0));
    assert.ok(Math.abs((inside-palmDivider(x,c,d))*d-.26-3.55)<.001);
    for(const [k,row] of rows.slice(1).entries()) {
      const dist=(j.x-(rows[k][0]+row[0])/2)*d;
      if(dist>0 && dist<reach)assert.ok(medians.concrete[bed][k],j.name+" bare taper");
    }
    for(const p of plants) {
      const dist=(j.x-p.x)*d;
      if(dist>0)assert.ok(dist-p.radius>=reach,j.name+" vegetation in turn at "+p.x);
    }
  }
  assert.equal(lefts,10);
  assert.ok(medians.concrete[site(6540)].every(Boolean));
  assert.ok(plants.some(p=>p.kind==="palm" && p.x>4942 && p.x<4998));
  for(const [start,end] of [[5251.4,5282],[6383.4,6416]])
    assert.ok(plants.some(p=>p.kind==="palm" && p.x>start && p.x<end));
});

test("13th uses a longer westbound pocket unless the next opening needs a turn",()=>{
  const j=palmOpenings.find(j=>j.x===5358);
  assert.equal(j.backward,99);
  assert.equal(j.forward,76);
  assert.equal(palmPocket(5419,-1),1);
  assert.equal(palmPocket(5439,-1),.5);
  assert.equal(palmPocket(5457,-1),0);
  assert.equal(palmPocket(5419,1),0);
  const cross=x=>({x,half:7,turnBay:true,north:40,south:40});
  const fit=other=>fitTurnPockets([{...cross(0),backwardReach:99},other],
    {forward:3,backward:3},47,6.4)[0].backward;
  assert.equal(fit(cross(90)),45);
  assert.equal(fit({...cross(90),north:0}),76.6);
});

test("The car wash and Saturn returns flare smoothly from straight concrete to the full bed",()=>{
  for(const [start,d,width,end] of [[5282,1,.75,5344.6],[5457,-1,.55,5371.4],[6416,1,.75,6490]]) {
    const rows=medians.beds.find(b=>b[0][0]<=start && b.at(-1)[0]>=start);
    assert.ok(rows.slice(1).every(([x],i)=>Math.fround(x)>Math.fround(rows[i][0])));
    let previous=6.08;
    for(let k=0;k<=36;k++) {
      const x=start+d*k,[,,n,,s]=samplePalm(rows,x);
      assert.ok(s-n<=previous+.001 && previous-(s-n)<.24,"sharp curb at "+x);
      if(!k)assert.ok(Math.abs(s-n-6.08)<.001);
      if(k===1 || k===36)assert.ok(previous-(s-n)<.015);
      previous=s-n;
    }
    assert.equal(palmPocket(start+d*36,d),1);
    for(const [x,,n,,s] of rows) {
      if((x-start)*d<36)continue;
      const r=(width-.15)/2,dist=(end-x)*d;
      const inset=dist>=r ? 0 : r-Math.sqrt(r*r-(r-dist)**2);
      assert.ok(Math.abs((s-n)-(width-2*inset))<.002,"rounded end at "+x);
      assert.ok(Math.abs((n+s)/2-westSection(x)[2]+d*(.51+width/2))<.001);
    }
  }
});

test("The Saturn mast footing stays entirely on the concrete behind the rounded tip",()=>{
  const [x,y,z]=saturnApproaches(6506).find(a=>a.heading==="west").median;
  const i=medians.beds.findIndex(b=>b[0][0]<=x && x<=b.at(-1)[0]);
  const bed=medians.beds[i];
  for(const u of [x-.25,x,x+.25]) {
    const [,a,n,b,s]=samplePalm(bed,u);
    assert.ok(z-.25>n && z+.25<s);
    assert.ok(medians.concrete[i][bed.findIndex(r=>r[0]>u)-1]);
    if(u===x)assert.equal(y,(a+b)/2);
  }
});

test("West of 16th one edge stays straight as the planted bed narrows to bare concrete",()=>{
  const i=medians.beds.findIndex(b=>b[0][0]<5919 && b.at(-1)[0]>5919);
  for(const x of [5790,5846,5872,5890,5919]) {
    const [,,n,,s]=samplePalm(medians.beds[i],x);
    assert.ok(Math.abs(n-westSection(x)[2]+3.04)<.003);
    assert.equal(palmPocket(x,1),0);
    if(x>=5890) assert.ok(Math.abs(s-n-.55)<.001);
    if(x===5790) assert.ok(Math.abs(s-n-6.08)<.001);
  }
  medians.beds[i].slice(1).forEach(([x],k)=>{
    if(x>5845)assert.equal(medians.concrete[i][k],true);
  });
});

test("Palm has one uninterrupted island between the 16th and Saturn crossings",t=>{
  const from=5950.4,to=6490;
  const index=medians.beds.findIndex(b=>b[0][0]===from && b.at(-1)[0]===to);
  assert.ok(index>=0);
  const rows=medians.beds[index],cap=medians.concrete[index];
  assert.equal(cap.length,rows.length-1);
  for(const x of [6171,6372,6392]) {
    assert.ok(!palmOpenings.some(o=>o.x===x));
    for(const d of [-1,1])assert.equal(palmPocket(x-d*24,d),0);
    const [,,n,,s]=samplePalm(rows,x);
    assert.ok(Math.abs(s-n-6.08)<.002);
  }
  const edited=structuredClone(west);
  edited.junctions.push({...west.junctions.find(j=>j.name==="16th"),name:"Inferred entrance",x:6050});
  assert.throws(()=>buildPalmMedians(edited),/continuous median/);

  const layers=palmMedians();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const faces=[];
  for(const layer of [7,13]) {
    const p=layers.find(l=>l.layer===layer).geometry.attributes.position;
    const vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)];
    for(let i=0;i<p.count;i+=3)if(p.getX(i)>from-.01 && p.getX(i)<to+.01)
      faces.push([vertex(i),vertex(i+1),vertex(i+2)]);
  }
  // Follow the actual divider as its centre moves to open the turn lane.
  for(let x=from+.01;x<to;x+=.25) {
    const [,,n,,s]=samplePalm(rows,x);
    const [,y,c,,,,,slope]=westSection(x);
    for(const f of [.06,.5,.94]) {
      const z=n+(s-n)*f;
      assert.ok(elevation(faces,x,z)>y-Math.abs(c-z)*slope+.09,"missing raised surface at "+x);
    }
  }
  // Look horizontally across both seams, halfway up the 18 mm lip.
  let joins=0;
  for(let i=1;i<cap.length;i++)if(cap[i]!==cap[i-1]) {
    const [x,a,n,b,s]=rows[i];
    const ends=faces.filter(tri=>tri.every(v=>Math.abs(v[0]-x)<.001))
      .map(tri=>tri.map(([u,y,z])=>[z,u,y]));
    for(const f of [.2,.5,.8])assert.ok(Math.abs(elevation(ends,n+(s-n)*f,a+(b-a)*f+.009)-x)<.001);
    joins++;
  }
  assert.equal(joins,2);
});

test("Early lefts respect the available arms, lane directions and opposite pocket",()=>{
  const earlyLeft={dir:-1,reach:78,taper:26},both={forward:3,backward:3};
  const a={x:0,half:5,north:35,south:35,turnBay:false,earlyLeft};
  const b={...a,x:117,earlyLeft:{...earlyLeft,dir:1}};
  const fit=(sites,flow=both)=>fitTurnPockets(sites,flow,47,6.4);
  assert.deepEqual(fit([a,b]).map(j=>[j.forward,j.backward]),[[0,58.5],[58.5,0]]);
  for(const street of [{...a,south:0},{...b,north:0}])assert.equal(fit([street])[0].pocket,0);
  assert.equal(fit([a],{forward:3,backward:0})[0].pocket,0);
  assert.equal(fit([a,{...b,x:48}])[0].pocket,0);
});

test("Palm opens three early left lanes and stays raised between 10th and 11th",()=>{
  for(const [name,d,reach,taper] of [["12th",-1,76,32],["11th",1,58.5,26],["10th",-1,58.5,26]]) {
    const {x}=west.junctions.find(j=>j.name===name);
    const opening=palmOpenings.find(j=>j.x===x);
    assert.equal(d>0?opening.forward:opening.backward,reach);
    assert.equal(d>0?opening.backward:opening.forward,name==="11th"?47:0);
    const start=x-d*reach;
    const bed=medians.beds.find(rows=>rows[0][0]<start && rows.at(-1)[0]>start);
    for(const [along,width] of [[0,6.08],[taper/2,3.415],[taper,.75],[reach-17,.75]]) {
      const u=start+d*along;
      const [,,n,,s]=samplePalm(bed,u);
      assert.ok(Math.abs(s-n-width)<.002,name+" width at "+u);
      assert.equal(palmPocket(u,-d),0);
    }
    const tip=d<0?bed[0]:bed.at(-1);
    assert.ok(Math.abs(tip[4]-tip[2]-.15)<.001,name+" rounded nose");
  }
  const island=medians.beds.find(rows=>rows[0][0]===4789.4);
  assert.equal(island.at(-1)[0],4881.6);
  assert.ok(medians.concrete[medians.beds.indexOf(island)].every(Boolean));
  for(let x=4790;x<=4881;x+=.1) {
    assert.equal(palmPocket(x,1)*palmPocket(x,-1),0);
    const [,,n,,s]=samplePalm(island,x);
    assert.ok(s-n>=.749,"gap between queues at "+x);
  }
  assert.equal(palmPocket(4895+40.5,-1),.5);
});
