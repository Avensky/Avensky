// Run from the repository root using Node 24. All coordinates are from the
// game world. Draw coastline and relief by clipping the land triangles.
import { readFileSync, writeFileSync } from "node:fs";
import { regionalCourts, courtBays } from "../../frontend/src/worldBuilder/generation/regionalCourts.ts";
import { retailSites } from "../../frontend/src/worldBuilder/generation/retailSites.ts";
import { demoSpec } from "../../frontend/src/worldBuilder/generation/dealerTrial.ts";

const objects = JSON.parse(readFileSync("avenlab-server/src/assets/blocks/binational_practice_colliders.json", "utf8")).authored_layout.objects;
const [mall, ...dealers] = retailSites;
dealers.sort((a,b) => a.z - b.z);
const court = regionalCourts.find(item => item.id === mall.id);
const ink = "#14373b", muted = "#456165", paper = "#fcfbf7", teal = "#226963", sun = "#eaaa3a";
const fmt = n => Math.round(n*10)/10;
const rect = (x,y,w,h,c,r=0) => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" rx="'+r+'"/>';
const label = (x,y,size,s,color=ink,weight=400,anchor="start") =>
  '<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="'+weight+'" fill="'+color+'" text-anchor="'+anchor+'">'+String(s).replaceAll("&","&amp;").replaceAll("<","&lt;")+'</text>';
const circle = (x,y,r,c) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
const stroke = (d,c,w) => '<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linejoin="round"/>';
const start = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 1130" width="1280" height="1130" font-family="Arial, sans-serif" role="img" aria-labelledby="title desc">'+
  '<title id="title">Chula Vista Center and four proposed dealerships</title><desc id="desc">Game map with planned sites, a north-up mall plan and the four sample inventories. Parking and car displays are part of the site previews.</desc>'+
  '<defs><clipPath id="map"><rect x="44" y="164" width="556" height="876" rx="14"/></clipPath><clipPath id="lot"><rect x="636" y="222" width="406" height="442" rx="10"/></clipPath></defs>';
const xy = ([x,,z]) => [fmt(328+x*.18),fmt(688+z*.18)];
const uv = ([x,,z]) => [fmt(840+(x-mall.x)*2.52),fmt(449+(z-mall.z)*2.52)];
function above(triangle, level) {
  const polygon = [];
  for (let i=0;i<3;i++) {
    const a = triangle[i], b = triangle[(i+1)%3];
    if (a[1]>=level) polygon.push(a);
    if ((a[1]>=level)!==(b[1]>=level))
      polygon.push(a.map((v,k) => v+(b[k]-v)*(level-a[1])/(b[1]-a[1])));
  }
  return polygon.length ? "M"+polygon.map(xy).join("L")+"Z" : "";
}
const levels = [0,15,35,55], polygons = levels.map(() => "");
let routes = "", frontage = "";
for (const o of objects) {
  const [cx,cy,cz] = o.position;
  if (!o.terrain || Math.abs(cx)>2000 || cz< -3300 || cz>2350) continue;
  const a = o.yaw*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
  const [w,h,d] = o.size;
  const pts = o.terrain.points.map(([x,y,z]) => [cx+c*x*w+s*z*d,cy+y*h,cz-s*x*w+c*z*d]);
  const n = o.terrain.columns;
  if (o.id.startsWith("binational-land-")) {
    for (let i=0;i<pts.length-n;i++) if ((i+1)%n) {
      for (const face of [[pts[i],pts[i+n],pts[i+1]],[pts[i+1],pts[i+n],pts[i+n+1]]])
        levels.forEach((level,k) => { polygons[k] += above(face,level); });
    }
  } else if (n===2 && /^(bi-i5-|south-bay-(street|i5|i805|sr|ramp)|bay-(strand|bridge-\d))/.test(o.id)) {
    const middle = pts.filter((_,i) => i%2===0).map((p,i) => p.map((v,k)=>(v+pts[2*i+1][k])/2));
    routes += "M"+middle.map(xy).join("L");
    if (o.name==="H Street") {
      const loop = [...pts.filter((_,i)=>!(i%2)),...pts.filter((_,i)=>i%2).reverse()];
      frontage += "M"+loop.map(uv).join("L")+"Z";
    }
  }
}
let svg = start+rect(0,0,1280,1130,"#efeee7")+rect(0,0,1280,132,ink)+
  label(44,38,16,"AVENSKY     /     SAN DIEGO + BAJA                                 WORLD BUILDER", "#a6d9d0",700)+
  label(42,95,46,"Chula Vista Center & the auto rows",paper,700)+
  label(1234,89,17,"PLACEMENT STUDY", "#f6c775",700,"end");
svg += '<g clip-path="url(#map)">'+rect(44,164,556,876,"#9fcad3");
levels.forEach((_,k) => {
  const color = ["#eceddc","#dae4cb","#c7daba","#b0cdaa"][k];
  svg += '<path fill="'+color+'" stroke="'+color+'" stroke-width=".6" d="'+polygons[k]+'"/>';
});
svg += stroke(routes,paper,5)+stroke(routes,"#6f8581",1.5)+'</g>'+
  label(68,201,15,"GAME WORLD   /   PROPOSED SITES",ink,700)+
  label(565,197,14,"N",ink,700,"middle")+stroke("M565 231v-24m-6 10 6-10 6 10",ink,2.2)+
  label(83,675,17,"PACIFIC", "#315c69",700)+label(83,697,17,"OCEAN","#315c69",700)+
  rect(162,314,39,24,ink,5)+label(181,331,15,"I-5",paper,700,"middle")+rect(518,762,58,24,ink,5)+label(547,779,14,"SR 54",paper,700,"middle")+
  stroke("M75 989v6h90v-6",ink,2)+label(75,1017,14,"500 game m",ink,700);
[...dealers,mall].forEach((site,i) => {
  const [x,y] = xy([site.x,0,site.z]);
  const num = i===4 ? "M" : String(i+1).padStart(2,"0");
  const lx = i===4 ? 226 : i===3 ? 212 : 75;
  svg += stroke("M"+(lx+198)+" "+y+"H"+x,ink,1.6)+rect(lx,y-28,207,56,paper,9)+
    label(lx+12,y-4,16,site.name,ink,700)+label(lx+12,y+16,14,site.area.split(" · ")[0],muted)+
    circle(x,y,21,paper)+circle(x,y,17,site.color)+label(x,y+5,15,num,"white",700,"middle");
});
svg += rect(620,164,616,520,paper,14)+label(643,202,26,"Chula Vista Center",ink,700)+label(1212,200,16,"114 × 140 m",muted,700,"end")+
  '<g clip-path="url(#lot)">'+rect(636,222,406,442,"#e5ebd9")+
  '<path fill="#728387" d="'+frontage+'"/>'+
  '<g transform="translate(840 449) rotate('+(-mall.yaw)+') scale(2.52) translate(0 -14)">';
svg += rect(-57,-56,114,140,"#495e64")+rect(-47,-16,94,86,"#e7d5b9")+
  rect(-42,-6,84,72,"#f6ead6")+rect(-42,-10,84,4,sun)+rect(42,10,5,56,sun);
for (const z of [-53,-39,-33,-19,73]) for (const side of [-1,1])
  for (let i=0;i<=(z===73?12:13);i++) svg += rect(side*(3+i*3)-.17,z-3,.34,6,paper);
for (let i=0;i<32;i++) svg+=rect(-2.1,-55.5+1.25*i,4.2,.48,paper);
for (let i=0;i<11;i++) svg+=rect(-2.1,71+1.2*i,4.2,.48,paper);
for (const side of [-1,1]) for(let i=0;i<22;i++){
  const z=-52+i*6;
  if (Math.abs(z+46)>5 && Math.abs(z+26)>5 && z<74) svg+=rect(52*side,-1+z,.3,2.5,sun);
}
court.rows.forEach((row,j)=>[...row].forEach((k,i)=>{
  const x=i*12-36,z=j*12;
  if(k==="~") svg+=circle(x,z,4.1,"#5cb5c8")+circle(x,z,1.6,paper);
  if(k==="o") svg+=circle(x,z,3.8,"#85a96a");
  if(k==="+") svg+=rect(x-4,z-4,8,8,"#c9b895");
}));
for(const bay of courtBays(court)) {
  if (bay.level) continue;
  const col="FD".includes(bay.key) ? "#b95237" : teal;
  svg+=rect(bay.x-bay.span*6+.45,bay.z-5.55,bay.span*12-.9,11.1,col,.7);
  svg+='<g transform="translate('+bay.x+' '+bay.z+') rotate('+(-bay.yaw)+')">'+rect(-2,4.4,4,1.3,paper)+'</g>';
}
svg+='</g></g>'+'<g transform="translate(942 251) rotate(15.53)">'+label(0,0,14,"H Street",paper,700,"middle")+'</g>';
const notes = [
  [2,73,"Front aisle","24 spaces"],
  [24,12,"Fountain","Outdoor paseo"],
  [6,0,"Bayfront Cinema","Upper gallery"],
  [0,-34,"Rear aisles","104 spaces"],
];
notes.forEach(([u,v,name,detail],k)=>{
  const a=mall.yaw*Math.PI/180, x=fmt(840+2.52*(u*Math.cos(a)+(v-14)*Math.sin(a)));
  const y=fmt(449+2.52*(-u*Math.sin(a)+(v-14)*Math.cos(a)));
  const dest=280+k*106;
  svg+=stroke("M"+x+" "+y+"L1024 "+dest+"H1052",paper,4)+
    stroke("M"+x+" "+y+"L1024 "+dest+"H1052",ink,1.4)+circle(x,y,6,paper)+circle(x,y,4,k===2?"#bd4b30":ink)+
    label(1061,dest+4,16,name,ink,700)+label(1061,dest+26,15,detail,muted);
});
svg+=rect(620,704,616,336,paper,14)+label(642,744,24,"Showroom lineup",ink,700)+
  label(1214,742,14,"SAMPLE PRICES  /  AVB",muted,700,"end");
const short = {brz:"BRZ",mini:"Mini Cooper",ae86:"AE86",skyline34:"Skyline R34",supra:"Supra",camaro:"Camaro",cx30:"CX-30",charger70:"1970 Charger",landcruiser:"Land Cruiser",fortuner:"Fortuner"};
dealers.forEach((site,i)=>{
  const y=782+i*68;
  const prices=site.stock.map(id=>demoSpec(id).price);
  svg+=circle(662,y+5,17,site.color)+label(662,y+10,15,"0"+(i+1),"white",700,"middle")+
    label(696,y,18,site.name,ink,700)+label(696,y+24,16,site.stock.map(id=>short[id]).join("   /   "),muted)+
    label(1212,y,16,Math.min(...prices).toLocaleString("en-US")+" – "+Math.max(...prices).toLocaleString("en-US"),ink,700,"end");
});
svg+=label(44,1082,16,"Terrain and selected roads from the shared game map. Markers are approximate. The preview does not add routes or spend AVB.",ink,500)+
  label(44,1108,14,"WORLD BUILDER     /     MALLS & CARS              •              16 LISTINGS     /     10 MODELS              •              126 m ASSISTED LAP",muted,700)+'</svg>\n';
writeFileSync("docs/world-builder/chula-vista-auto-rows.svg",svg);
