// Node 24, run from the repository root. Coordinates and stock come from
// the authored world itself. The inset shares the units of the game map.
import { readFileSync, writeFileSync } from "node:fs";
import { dealerLocations, dealerId, accessId, isAutoRow } from "../../frontend/src/worldBuilder/generation/dealerLocations.ts";
const objects = JSON.parse(readFileSync("avenlab-server/src/assets/blocks/binational_practice_colliders.json","utf8")).authored_layout.objects;
const get=id=>objects.find(o=>o.id===id);
const stores=dealerLocations.map(s=>({...s,anchor:get(dealerId(s))}));
const row=stores.filter(isAutoRow);
const ink="#16383e", soft="#45646a", bg="#f3f2eb", paper="#fffefa", gold="#efb951";
const f=n=>Math.round(n*100)/100;
const box=(x,y,w,h,color,r=0)=>'<rect x="'+f(x)+'" y="'+f(y)+'" width="'+f(w)+'" height="'+f(h)+'" fill="'+color+'" rx="'+r+'"/>';
const label=(x,y,t,size,color=ink,b=400,align="start")=>'<text x="'+f(x)+'" y="'+f(y)+'" font-size="'+size+'" font-weight="'+b+'" fill="'+color+'" text-anchor="'+align+'">'+String(t).replaceAll("&","&amp;")+'</text>';
const stroke=(d,c,w=1,dash="")=>'<path d="'+d+'" stroke="'+c+'" stroke-width="'+w+'" fill="none" stroke-dasharray="'+(dash||"none")+'"/>';
const dot=(x,y,r,c)=>'<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+r+'" fill="'+c+'"/>';
const X=x=>f(197+(x-548)*1.8), Z=z=>f(222+(z-142)*1.8);
const P=(x,z)=>X(x)+","+Z(z);
let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="1300" viewBox="0 0 1320 1300" font-family="Arial,sans-serif" role="img" aria-labelledby="title description"><title id="title">Mile of Cars in Avensky</title><desc id="description">Five west-facing dealerships and the approach to Sweetwater Road. Three additional dealer locations are shown on the city locator.</desc><defs><clipPath id="map"><rect x="40" y="182" width="800" height="1002" rx="12"/></clipPath></defs>'+
  box(0,0,1320,1300,bg)+box(0,0,1320,144,ink)+label(44,42,"AVENSKY     /     SAN DIEGO + BAJA     /     WORLD PLACEMENT",17,"#9ad7cd",700)+
  label(40,108,"National City    /    Mile of Cars",50,paper,700)+label(1270,66,"08   DEALER LOCATIONS",18,gold,700,"end")+
  label(1270,101,"28 cars    +    11 display bikes",19,paper,400,"end");
svg+='<g clip-path="url(#map)">'+box(40,182,800,1002,"#dfe9d7");
for(let z=150;z<700;z+=50) svg+=stroke("M40 "+Z(z)+"H840","#cddbc9");
for(let x=475;x<916;x+=50) svg+=stroke("M"+X(x)+" 182V1184","#cddbc9");
const street=get("south-bay-street-22-0-36");
const pts=street.terrain.points.map(([x,,z])=>P(street.position[0]+x*street.size[0],street.position[2]+z*street.size[2]));
svg+='<path d="M'+pts.filter((_,i)=>i%2===0).join("L")+"L"+pts.filter((_,i)=>i%2).reverse().join("L")+'Z" fill="#59696c"/>';
const ramp=get(accessId), a=ramp.yaw*Math.PI/180;
const at=t=>P(ramp.position[0]+t*Math.cos(a),ramp.position[2]-t*Math.sin(a));
svg+=box(X(541),Z(161),25.2,397*1.8,"#536166")+box(X(539.5),Z(558),41.4,39.6,"#536166")+
  stroke("M"+at(-20)+"L"+at(56),"#536166",18)+
  stroke("M"+P(548,168)+"V"+Z(552),gold,1.8,"9 8");
svg+=label(70,226,"N",18,ink,700)+stroke("M77 280V238l-7 12m7-12 7 12",ink,2.5);
for(const [i,site] of row.entries()){
  const obj=site.anchor, [x,,z]=obj.position, y=Z(z);
  svg+=box(X(x-35),Z(z-27.5),53*1.8,55*1.8,"#748083",3)+box(X(x+12),Z(z-16),6*1.8,32*1.8,site.color)+
    stroke("M"+P(x-10,z-9)+"H"+X(x+10)+"V"+Z(z+9)+"H"+X(x-10),gold,2);
  for(const car of objects.filter(o=>o.vehicle && o.id.startsWith(obj.id+"-stock-"))){
    const [cx,,cz]=car.position;
    svg+='<g transform="translate('+X(cx)+' '+Z(cz)+') rotate('+(-car.yaw)+')">'+box(-2,-4.4,4,8.8,paper,1.4)+box(-1.65,-1.9,3.3,4,ink,.4)+'</g>';
  }
  if(site.style==="cycle") for(const offset of [-21,-18,-15,-12,12,15,18,21]) svg+=box(X(x-5),Z(z+offset)-1.35,7,2.7,gold,1);
  const note=["Sierra   /   Land Cruiser   /   Fortuner   /   CX-30","1970 Charger   /   Camaro   /   AE86   /   Mini","8 motorcycle displays   /   Street and touring","Supra   /   Skyline R34   /   BRZ   /   AE86","Land Cruiser   /   Fortuner   /   CX-30   /   Charger"][i];
  svg+=stroke("M"+X(x+19)+" "+y+"H348",soft,1.5)+box(345,y-48,463,96,paper,9)+dot(376,y,19,site.color)+
    label(376,y+6,String(i+1),17,"white",700,"middle")+label(409,y-13,obj.name,22,ink,700)+
    label(409,y+12,note,15,soft)+label(409,y+33,"X "+x+"     Z "+z,13,site.color,700);
}
svg+=box(365,931,443,199,paper,12)+label(389,966,"Sweetwater Road approach",22,ink,700)+
  label(389,999,"At X 600, Z 621, take the 10 m wide",17,soft)+label(389,1026,"approach northwest. Turn north onto",17,soft)+
  label(389,1053,"the lane beside South Bay Motors.",17,soft)+label(389,1095,"Local access only   /   GPS link pending",15,"#925121",700)+
  dot(X(600),Z(620.52),7,gold)+stroke("M"+P(600,620.52)+"H362",ink,1.4)+
  '<g transform="translate(143 814) rotate(-90)">'+label(0,0,"MILE OF CARS     /     FRONTAGE LANE",19,ink,700)+'</g>'+
  label(65,1148,"50 m",15,ink,700)+stroke("M65 1156v6h90v-6",ink,2)+'</g>';
svg+=box(866,182,414,1002,paper,12)+label(893,224,"Regional locator",26,ink,700)+
  label(893,254,"North up   /   game coordinates",16,soft)+box(890,278,366,452,"#eef1e8",8);
const sx=x=>f(1105+x*.126), sz=z=>f(630+z*.126);
for(const site of stores){
  const [x,,z]=site.anchor.position;
  svg+=dot(sx(x),sz(z),isAutoRow(site)?3.9:6,site.color);
  if(!isAutoRow(site)) svg+=label(906,sz(z)+5,site.name,15,ink,700)+stroke("M1070 "+sz(z)+"H"+(sx(x)-9),soft);
}
svg+=label(906,679,"National City",16,ink,700)+stroke("M1030 674H1168",soft)+
  label(890,783,"Around San Diego",22,ink,700);
const away=stores.filter(s=>!isAutoRow(s)).sort((a,b)=>a.z-b.z);
for(const [i,site] of away.entries()){
  const y=830+105*i;
  svg+=box(891,y-17,5,72,site.color)+label(909,y,site.name,19,ink,700)+
    label(909,y+26,site.id==="convoy"?"Kearny Mesa   /   Mesa Cycles · 3 bikes":site.area,15,soft)+
    label(909,y+51,"X "+site.anchor.position[0]+"     Z "+site.anchor.position[2],15,soft,700);
}
svg+=label(893,1154,"All eight sites have a repair stop.",16,ink,700)+
  label(42,1230,"Gold bays mark repair stops. Stock vehicles and motorcycles are static displays. The full showroom studies remain in the editor.",17,ink,600)+
  label(42,1264,"Game-scale approximation. The plan shows selected surfaces and omits unrelated roads and scenery.",16,soft)+'</svg>\n';
writeFileSync("docs/world-builder/national-city-auto-row.svg",svg);
