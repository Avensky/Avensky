// Candidate sites only. Independent land-use and driveway review precede activation.
import {readFileSync,writeFileSync} from "node:fs";
const world="avenlab-server/src/world/";
const ground=JSON.parse(readFileSync(world+"ibGround.json","utf8"));
const dirt=ground.patches[0];
function height(x,z){
  const u=(x-dirt.x)/5,v=(z-dirt.z)/5,i=Math.floor(u),j=Math.floor(v);
  const a=u-i,b=v-j,at=(r,c)=>dirt.rows[j+r][i+c]/ground.unitsPerMetre;
  return a+b<=1?at(0,0)*(1-a-b)+at(0,1)*a+at(1,0)*b:
    at(1,1)*(a+b-1)+at(0,1)*(1-b)+at(1,0)*(1-a);
}
const streets=JSON.parse(readFileSync(world+"ibShoreRoads.json","utf8"));
const second=streets.vertices.filter(([x,,z])=>x>3113000&&x<3114000&&z>14664000&&z<14686500)
  .map(p=>p.map(n=>n/1000)).sort((a,b)=>a[2]-b[2]);
const fifth=streets.vertices.filter(([x,,z])=>x>3788000&&x<3789000&&z>14660000&&z<14690000)
  .map(p=>p.map(n=>n/1000)).sort((a,b)=>a[2]-b[2]);
const sites=[
  // front centre, floor, inward direction, width, depth, clear height, bays, approach length
  ["Home Bay","residential",3424.5,15155.4,7.16,0,1,10,13,4.1,1,18.52,"#278c89"],
  ["Block Auto","commercial",3099,14675,3.94,-1,0,16,16,4.8,2,14.74,"#cf552c"],
  ["The Fitter","commercial",3779,14675,6.56,-1,0,22,22,6.2,2,9.38,"#196270"]
];
const round=n=>Math.round(n*10000)/10000;
function build([name,use,x,z,y,dx,dz,w,d,h,bays,run,accent]){
  const boxes=[],faces=[],doors=[];
  const point=(u,l,v)=>[x+dz*u+dx*v,y+l,z-dx*u+dz*v].map(round);
  const wall="#e1d4b7",dark="#29373b",steel="#768286",glass="#234655";
  function box(u,l,v,a,b,c,color,solid=true){
    boxes.push({center:point(u,l,v),size:(dx?[c,b,a]:[a,b,c]).map(round),color,solid});
  }
  // Foundations, header and structural members have matching compound solids.
  box(0,-.81,d/2,w,1.58,d,steel);
  box(0,h+.72,d/2,w+.6,.36,d+.6,dark);
  box(0,h+.27,.12,w,.54,.32,accent);
  box(0,h/2,d-.15,w,h+.98,.3,wall);
  for(const side of [-1,1]){
    box(side*(w/2-.15),h/2,d/2,.3,h+1,d,wall);
    box(side*(w/2-.36),.55,d/2,.14,1.1,d-.32,accent);
    for(let i=2;i<d-1;i+=3){
      box(side*(w/2+.02),h-.85,i,.06,1.12,2.45,glass,false);
      box(side*(w/2+.04),h-1.44,i,.11,.08,2.55,steel,false);
    }
  }
  for(let i=0;i<=bays;i++){
    const u=(w-.96)*(i/bays-.5);
    box(u,h/2,0,.96,h,.48,dark);
    for(let k=0;k<3;k++)box(u,.35+k*.29,-.25,.94,.14,.025,"#f1ae36",false);
  }
  for(let i=0;i<bays;i++){
    const u=(w-.96)*((i+.5)/bays-.5);
    doors.push([round(u),round((w-.96)/bays-.96)]);
    box(u,h+.1,d/2,.32,.1,d*.74,"#fff1c7",false);
    box(u,.51,d-.68,3.5,1.02,.96,accent);
    box(u,1.065,d-.68,3.6,.09,1.04,steel);
    for(let k=0;k<4;k++)box(u,.2+k*.2,d-1.17,3.2,.035,.035,dark,false);
    for(const side of [-1,1])box(u+side*2.2,.012,d/2,.09,.018,d-3,"#f5c04b",false);
  }
  if(use==="residential"){
    // Attached bungalow shell on the high side of the lot.
    box(8,1,7,6,5,11,wall);
    box(8,3.68,7,6.6,.36,12,dark);
    box(6.4,1.24,1.44,1.4,2.5,.12,accent);
    box(9,1.86,1.44,2.6,1.4,.12,glass);
    for(const u of [8.4,9,9.6])box(u,1.86,1.36,.065,1.42,.05,wall,false);
  }
  if(name==="The Fitter"){
    // Roof is the solid landing surface. Paint has no extra collision.
    for(const side of [-1,1]){
      box(2*side,h+.915,d/2,.85,.025,6,"#ffffff",false);
      box(8*side,h+.915,d/2,.28,.025,16,"#ffcf42",false);
      box(0,h+.915,d/2+8*side,16,.025,.28,"#ffcf42",false);
    }
    box(0,h+.915,d/2,4,.025,.85,"#ffffff",false);
  }
  const width=use==="residential"?5:w-1;
  const edge=name==="The Fitter"?fifth:second;
  function row(t,u){
    const [a,,b]=point(u,0,-run);
    let start=height(a,b)+.032;
    if(use==="commercial"){
      const i=edge.findIndex(p=>p[2]>=b);
      if(i<1)throw Error("Street edge needs review");
      const [,h0,z0]=edge[i-1], [,h1,z1]=edge[i];
      start=h0+(h1-h0)*(b-z0)/(z1-z0)+.002;
    }
    return point(u*(1+(w/width-1)*t),(start-y)*(1-t),-run*(1-t));
  }
  function quad(a,b,c,e){faces.push([a,c,b],[b,c,e]);}
  const offsets=[-width/2,width/2];
  if(use==="commercial")for(const [,,b] of edge)if(Math.abs(b-z)<width/2)offsets.push(b-z);
  if(name==="The Fitter")offsets.push(-7,-3,0,3,7);
  offsets.sort((a,b)=>a-b);
  for(let i=0;i<8;i++)for(let k=1;k<offsets.length;k++){
    const a=offsets[k-1],b=offsets[k];
    quad(row(i/8,a),row(i/8,b),row((i+1)/8,a),row((i+1)/8,b));
  }
  quad(point(-w/2,0,0),point(w/2,0,0),point(-w/2,0,d),point(w/2,0,d));
  return {name,use,x,z,y,dx,dz,w,d,h,run,doors,boxes,faces};
}
const data=JSON.stringify(sites.map(build))+"\n";
const path=world+"ibWorkshops.json";
if(process.argv.includes("--check")){
  if(readFileSync(path,"utf8")!==data)throw Error("Stale IB workshop plan");
}else writeFileSync(path,data);
