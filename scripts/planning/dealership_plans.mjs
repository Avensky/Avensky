// Scaled dealer-site drawings. Run from the repo root on Node 24.
import { writeFileSync } from "node:fs";
import { dealerPlans, displayPads, serviceBay, terrace } from "../../frontend/src/worldBuilder/generation/dealerPlans.ts";
import { retailSites } from "../../frontend/src/worldBuilder/generation/retailSites.ts";

const ink="#15333a", muted="#50666a", paper="#fffefa", faint="#e9e9e2";
const teal="#087f82", blue="#2173ac", amber="#b65721", glass="#a2d4d2";
const n=x=>Math.round(x*100)/100;
const p=(x,y)=>n(x)+" "+n(y);
const group=(x,y,angle=0)=>'<g transform="translate('+p(x,y)+') rotate('+angle+')">';
const end="</g>";
const label=(x,y,size,t,c=ink,b=400,a="start")=>
  '<text x="'+n(x)+'" y="'+n(y)+'" font-size="'+size+'" font-weight="'+b+'" text-anchor="'+a+'" fill="'+c+'">'+
    String(t).replaceAll("&","&amp;").replaceAll("<","&lt;")+'</text>';
const mid=(x,y,size,t,c=ink,b=600)=>label(x,y,size,t,c,b,"middle");
const rect=(x,y,w,h,c,r=0,extra="")=>'<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'" rx="'+r+'" fill="'+c+'" '+extra+'/>';
const dot=(x,y,r,c)=>'<circle cx="'+n(x)+'" cy="'+n(y)+'" r="'+r+'" fill="'+c+'"/>';
const path=(data,fill="none",stroke="none",w=1,extra="")=>'<path d="'+data+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+w+'" '+extra+'/>';
const line=(x,y,u,v,c,w=1,attrs="")=>path("M"+p(x,y)+"L"+p(u,v),"none",c,w,attrs);
const scale=11, X=x=>375+x*scale, Z=z=>563+z*scale;
const names=["Kearny Mesa","Miramar Road","Mission Valley","National City"];
const colors=["#18aca6","#e26338","#c89e5e","#79966d"];

function side(x,y,color,tall=false) {
  const body=tall ? "M-25 -3L-24 -13L-17 -20H11L17 -14L25 -12V-3Z" :
    "M-26 -3L-25 -9L-13 -11Q-2 -21 11 -12L22 -10L27 -5V-3Z";
  return group(x,y)+path(body,color,ink,1.2)+
    path(tall?"M-21 -13L-16 -18H10L15 -13Z":"M-11 -11Q-2 -18 10 -12L11 -11Z",ink)+
    line(-22,-6,22,-6,paper,1)+[-16,16].map(x=>dot(x,-4,4.7,ink)+dot(x,-4,2.2,paper)).join("")+end;
}
function car(x,z,c,angle=0){
  return group(X(x),Z(z),angle)+rect(-11.6,-25.2,23.2,50.4,c,6,'stroke="'+ink+'" stroke-width="1.6"')+
    path("M-9 -12Q0 -16 9 -12L8 -5H-8ZM-8 7H8L9 14Q0 17 -9 14Z",ink)+
    rect(-10,-4,1.8,10,ink)+rect(8.2,-4,1.8,10,ink)+rect(-8,20,16,2,paper,1)+end;
}
function street(plan,i){
  const left=X(-11-plan.width/2), w=plan.width*scale, right=left+w;
  const tall=i===3;
  const eaves=[5.15,8.7,6.35,5.15][i]*scale;
  let s=rect(45,116,660,137,"#eff4f0",5)+rect(45,252,660,3,ink);
  // Street side. The rear shell is an outline for massing, not a GLB rendering.
  if(plan.rear) s+=rect(left,252-plan.height*scale,w,plan.height*scale,i?"#799181":"#af694b");
  s+=rect(right,207,X(5)-right,4,"#ac9364")+rect(X(5),175,198,77,"#435659")+
    rect(X(5)+8,198,182,54,"#22383e")+rect(X(5)+66,198,3,54,"#6f8181")+
    mid(X(14),191,12,"SERVICE",paper,700)+rect(X(6.5),231,25,20,"#bf5141",1);
  for(let k=0;k<4;k++) s+=line(X(6.5)+2,234+k*4,X(6.5)+23,234+k*4,ink,1);
  s+=side(X(15),251,"#d3ddda",tall);
  s+=rect(left,252-eaves,w,eaves,glass)+rect(left,252-eaves-16,w,16,plan.color);
  for(let j=0;j<=8;j++) s+=rect(left+j*w/8-1.2,252-eaves,2.4,eaves,ink);
  s+=rect(left,212,w,2,ink)+rect(X(-6)-17.6,214,35.2,38,"#456365");
  if(i===0){
    s+=rect(left,174,w,8,"#a05b3d")+rect(X(-6)-32,206,64,6,plan.color);
    for(const x of [left,right-6]) s+=rect(x,174,6,78,"#a05b3d");
  }
  if(i===1){
    s+=path("M"+p(left-8,149)+"L"+p(right+19,140)+"l-2 6L"+p(left-8,155)+"Z",ink)+
      path("M"+p(left+15,149)+"l8 53H"+n(right-25)+"L"+p(right,252),"none",plan.color,6);
    const deck=X(terrace.x)-44;
    s+=rect(deck,201,88,5,ink)+rect(deck,189,88,12,"#79a8b5",0,'opacity=".5"')+
      rect(deck+2,206,3,46,ink)+rect(deck+83,206,3,46,ink)+side(X(terrace.x),200,"#e2e8e9");
  }
  if(i===2){
    const a=X(-5);
    s+=path("M"+p(a-66,183)+"a66 47 0 0 1 132 0Z",glass,"#af8b51",5);
    for(let k=-2;k<=2;k++){
      const h=47*Math.sqrt(1-k*k/9);
      s+=rect(a+22*k-1.2,183-h,2.4,h,"#a07e50");
    }
    s+=rect(a-66,181,132,3,"#a07e50");
    for(const x of [left,a-66,right]) s+=rect(x-3,179,6,73,"#bea575");
  }
  if(i===3){
    s+=line(left-8,168,right+8,186,"#263e48",7)+line(left-8,172,right+8,190,"#c28b51",3);
    for(let k=0;k<5;k++) s+=rect(left+k*6,174+k*.34,3.2,77-k*.34,"#b57a42");
  }
  s+=side(X(-16),250,colors[i],tall)+rect(X(-16)-35,249,70,3,"#d2a557");
  s+=mid(i===2?X(-17):X(-11),252-eaves-4.5,10.5,plan.name.toUpperCase(),paper,700);
  return s;
}

function ground(plan,i){
  const west=-11-plan.width/2, east=-11+plan.width/2, back=3-plan.depth;
  const r=(x,z,w,d,c,extra="")=>rect(X(x),Z(z),w*scale,d*scale,c,0,extra);
  const l=(x,z,u,v,c,w=1,extra="")=>line(X(x),Z(z),X(u),Z(v),c,w,extra);
  const txt=(x,z,v,size=14,c=ink,b=600)=>mid(X(x),Z(z),size,v,c,b);
  let s=rect(45,299,660,528,"#f0f0eb",0,'stroke="#b4c1ba" stroke-width="1.3"');
  for (let x=-25;x<30;x+=5) s+=l(x,-24,x,24,"#e0e3db");
  for (let z=-19;z<24;z+=5) s+=l(-30,z,30,z,"#e0e3db");
  s+=r(-27.8,6.5,5.6,17.5,"#d1e6ef")+r(-7.3,3,2.6,21,"#c0ded9")+
    r(10.5,2,7,22,"#f4ddcc")+r(23,-11.5,7,7,"#f4ddcc");
  s+=l(-30,-24,-30,24,muted,1)+l(-30,-24,30,-24,muted,1);
  s+=group(30,563,-90)+mid(0,0,13,"48 m",muted)+end+mid(375,289,13,"60 m     /     NORTH ↑",muted);
  const heavy='stroke="'+ink+'" stroke-width="2.6"';
  if(plan.rear) {
    const top=back-plan.rearDepth;
    s+=r(west,top,plan.width,plan.rearDepth,"url(#hatch)",heavy)+
      txt(-11,back-plan.rearDepth/2-.7,i===0?"EXISTING BOOKSTORE":"ECO COMMERCIAL",15)+
      txt(-11,back-plan.rearDepth/2+1.4,"Closed rear shell",14,muted,400);
  }
  s+=r(west,back,plan.width,plan.depth,"#fffbec",heavy)+
    l(west,3,-7.6,3,teal,5)+l(-4.4,3,east,3,teal,5)+l(-7.6,3,-4.4,3,paper,5);
  if(!plan.rear){
    s+=r(-18,back+2.7,6,1.35,plan.color)+r(-16.5,back+5,3,.9,"#ceb78a")+
      r(-5.5,back+1.5,5,1.4,"#ceb78a")+txt(-15,back+8,"Handover",14)+txt(-3,back+5,i===2?"Café":"Desk",14);
    if(i===2){
      s+=l(-11,back,-11,3,"#b39d73",2);
      for(let k=0;k<5;k++) s+=l(-11,back+k*4,1,back+k*4,"#b39d73",1.2,'stroke-dasharray="4 4"');
      s+=txt(-5,-6.3,"Vault",14,"#78623b");
    }
    if(i===1){
      s+=r(terrace.x-4,3,8,4.5,"#f5dcda",'stroke="'+plan.color+'" stroke-width="2" stroke-dasharray="6 3"')+
        txt(-18,5.72,"Roof deck",12,plan.color,700);
    }
  }
  s+=r(-3.45,-2.15,2.4,1.1,"#bf9454")+r(-19.4,-3.45,6.8,4.9,"#eedcb6");
  for(const [j,pad] of displayPads.entries()){
    if(j) s+=r(pad.x-2.25,8,4.5,6,"none",'stroke="#a2b2af" stroke-width="1.5"');
    s+=car(pad.x,pad.z,j?[ink,"#d7dfde","#83a1ab","#c08054"][j]:colors[i],-pad.yaw);
  }
  s+=txt(-13.5,16,"For sale",14)+txt(-16,2.3,"Feature car",12,"#796031");
  for(let j=0;j<3;j++) s+=r(-2.5+3.2*j,12,3.2,6,"#fafaf6",'stroke="#8ba3a0" stroke-width="1.3"');
  s+=txt(2.3,10.6,"Visitors",14);
  const {x,z,width:w,depth:d}=serviceBay;
  s+=r(x-w/2,z-d/2,w,d,"#fffbf6",heavy)+l(5,-18,5,2,ink,5)+l(5,-18,23,-18,ink,5)+
    l(10.5,2,17.5,2,"#f4ddcc",5)+l(23,-11.5,23,-4.5,"#f4ddcc",5);
  s+=txt(14,-20,"REPAIR   /   18 × 20 m",15,amber,700);
  s+=r(x-w*.3,z-d*.325,w*.6,d*.65,"#f9e3d0",'stroke="'+amber+'" stroke-width="1.5" stroke-dasharray="5 3"');
  for(const [k,b] of [-4,-6.5,-9,-12].entries()) s+=r(6.35,b-.75,1.3,1.5,k?muted:"#b33725");
  s+=txt(14,-12.3,"STOP",14,amber,700)+txt(14,-2.6,"10.8 × 13 m",13,amber,600)+car(14,-8,"#e6ab73",180);
  const arrow=(x,z,u,v,c,id)=>l(x,z,u,v,c,3.2,'marker-end="url(#'+id+')"');
  s+=arrow(-25,8,-25,21,blue,"blue")+arrow(-6,22,-6,1.25,teal,"walk")+
    arrow(14,22,14,1,amber,"service")+arrow(19.85,-8,29,-8,amber,"service")+
    txt(25.85,-12.6,"Exit",13,amber);
  s+=rect(45,827,660,34,ink,0)+mid(X(-25),849,13,"TEST ↓","#abdafa")+
    mid(X(-6),849,13,"ENTRY ↑","#9ce2cf")+mid(X(14),849,13,"SERVICE ↑","#f7c397");
  return s;
}

let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 2080" width="1600" height="2080" font-family="Arial, sans-serif" role="img" aria-labelledby="title desc">'+
  '<title id="title">Four dealerships for San Diego and the South Bay</title>'+
  '<desc id="desc">Four front elevations and site plans at a common scale. Test-drive handoff west, walk-in entrance in the middle, service entry east, workshop pickup to the east side.</desc>'+
  '<defs><pattern id="hatch" patternUnits="userSpaceOnUse" width="10" height="10"><rect width="10" height="10" fill="#e2e8df"/><path d="M0 10L10 0" stroke="#d0dacd" stroke-width="2"/></pattern>';
for (const [id,c] of [["blue",blue],["service",amber],["walk",teal]]) svg+='<marker id="'+id+'" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0 0L5 2.5L0 5Z" fill="'+c+'"/></marker>';
svg+='</defs>'+rect(0,0,1600,2080,faint)+rect(0,0,1600,145,ink)+
  label(40,43,18,"AVENSKY     /     SAN DIEGO + BAJA     /     DESIGN STUDIES",glass,700)+
  label(38,109,47,"The showroom and the service lane",paper,700)+
  label(1555,58,18,"FOUR DEALERSHIPS",paper,700,"end")+
  label(1555,95,18,"60 × 48 m lots   ·   11 px per game metre",glass,400,"end");
for(const [i,plan] of dealerPlans.entries()){
  const site=retailSites.find(s=>s.id===plan.site);
  svg+=group(38+(i%2)*774,171+Math.floor(i/2)*914)+rect(0,0,750,889,paper,12)+
    rect(25,22,42,40,plan.color,6)+mid(46,49,18,"0"+(i+1),paper,700)+
    label(82,48,26,site.name,ink,700)+label(711,46,16,names[i],muted,600,"end")+
    label(28,88,17,plan.name+"    /    "+plan.concept,plan.color,700)+
    label(710,88,15,n(plan.width)+" × "+plan.depth+" m gallery",muted,500,"end")+
    street(plan,i)+ground(plan,i)+end;
}
svg+=label(40,2016,18,"The blue lane marks test-drive handoff. The assisted lap runs separately. Orange shows the repair stop and proposed pickup direction.",ink,600)+
  label(40,2050,17,"Hatching marks the retained shell. Elevations and vehicles are schematic. Driveway connections and clearance still require a site test.",muted)+
  line(1420,2042,1530,2042,ink,4)+line(1420,2036,1420,2048,ink,2)+line(1530,2036,1530,2048,ink,2)+mid(1475,2027,15,"10 m",ink,700)+'</svg>\n';
writeFileSync("docs/world-builder/dealership-plans.svg",svg);
