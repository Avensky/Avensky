import {makePieceObject,pieceById,type LayoutObject,type LayoutPart,type V3} from "../document/layoutDocument.ts";
import {terrainPatch} from "../document/terrainGrid.ts";
import {colliderBox} from "./excavation.ts";

const chalk="#fff9df",steel="#25474c",path="#ddc7a7";
// North edge joins the community park's south walk at local (0, -26).
// All positions in metres. Paint and net strings never add collision ridges.
export function sportsPark(offset=0){
  const items:LayoutObject[]=[];
  function push(o:LayoutObject){
    o.id="sport-"+items.length;
    o.position[2]+=offset;
    items.push(o);
  }
  function prop(id:string,x:number,z:number,yaw=0,h=.025){
    const piece=pieceById(id)!;
    push(makePieceObject(piece,"sport",piece.label,[x,h,z],yaw));
  }
  function surface(name:string,x:number,z:number,w:number,d:number,color:string,h=.025){
    push(terrainPatch("pad",name,[-1,1].map(s=>[[x-w/2,h,z+s*d/2],[x+w/2,h,z+s*d/2]]),
      color,"terrain-grid",h===0?"grass":"firm"));
  }
  function assembly(name:string,piece:string,location:V3,size:V3){
    const o=colliderBox(name,piece,location,size,steel,0,false);
    o.parts=[];
    function bar(x:number,y:number,z:number,w:number,h:number,d:number,color:string,solid=false){
      const normalized=(a:V3)=>a.map((n,i)=>n/size[i]||0) as V3;
      const p:LayoutPart={shape:"box",position:normalized([x,y,z]),size:normalized([w,h,d]),color,solid};
      o.parts.push(p);o.solid ||= solid;
    }
    push(o);o.name=name;
    return bar;
  }
  function arc(name:string,x:number,z:number,r:number,a=0,b=2*Math.PI,h=.059,width=.09,color=chalk){
    const points=Array.from({length:49},(_,i)=>{
      const angle=a+(b-a)*i/48;
      return [r+width/2,r-width/2].map(radius=>[x+radius*Math.cos(angle),h,z+radius*Math.sin(angle)] as V3);
    });
    const o=terrainPatch("stripe",name,points,color);
    for(const point of o.terrain!.points)for(let i=0;i<3;i++)if(Object.is(point[i],-0))point[i]=0;
    o.solid=false;
    push(o);
  }
  surface("Sports lawn",0,0,124,52,"#71924b",0);
  for(const s of [-1,1]){
    surface("Sports promenade",0,s*21,118,3,path);
    for(const x of [-59,-19,16,59])surface("Court walk",x,s*9.75,2.6,19.5,path);
    for(const x of [-52,-39,-26,-13,13,26,39,52])prop("coastal-feather-palm",x,s*24,x*13);
    for(const x of [-46,-32,-20,-6,6,20,32,46]){
      const bed=makePieceObject(pieceById("plant-bed")!,"bed","Sideline planting",[x,.01,s*24.25],0);
      bed.size=[10,.71,3.1];
      push(bed);
    }
    for(const x of [-50,-29,-7,7,29,50])prop("stage-prop-166",x,s*18.6,s<0?180:0);
  }
  surface("Park connection",0,-24.25,3,3.5,path);
  // The original ramps are a single model. Separate banks and grind rails
  // keep the outer practice lanes useful even with just the base game.
  surface("Skate plaza",-39,0,34,34,"#b1aaa0");
  prop("stage-prop-38",-39,0);
  for(const s of [-1,1]){
    const bank=colliderBox("Practice bank","skate-bank",[-51,.03,s*11],[5,1.05,5],"#848d92",s>0?0:180);
    bank.name="Practice bank";bank.parts[0].shape="wedge";push(bank);
    const rail=assembly("Grind rail","skate-rail",[-41,.03,s*11],[6,.56,.12]);
    rail(0,.51,0,6,.09,.09,steel,true);
    for(const x of [-2.6,0,2.6])rail(x,.24,0,.07,.48,.07,steel,true);
    const ledge=colliderBox("Skate ledge","skate-ledge",[-30,.03,s*11],[6,.4,1.3],"#d5c9b7");
    ledge.name="Skate ledge";push(ledge);
  }
  surface("Basketball apron",0,0,21,34,"#436e75");
  surface("Basketball court",0,0,15,28,"#c9764c",.039);
  const line=assembly("Basketball lines","basketball-lines",[0,.05,0],[15.2,.025,28.2]);
  line(0,.004,0,15,.006,.09,chalk);
  arc("Center circle",0,0,1.8);
  for(const s of [-1,1]){
    line(s*7.5,.004,0,.09,.006,28,chalk);line(0,.004,s*14,15,.006,.09,chalk);
    surface("Painted key",0,s*11.1,4.9,5.8,"#386879",.045);
    line(0,.004,s*8.2,4.9,.006,.09,chalk);
    for(const edge of [-1,1]){
      line(edge*2.45,.004,s*11.1,.09,.006,5.8,chalk);
      line(edge*6.6,.004,s*12.5,.09,.006,3,chalk);
    }
    arc("Free throw circle",0,s*8.2,1.8);
    const angle=Math.acos(6.6/6.75);
    const start=s>0?Math.PI+angle:angle;
    arc("Three point line",0,s*12.425,6.75,start,start+Math.PI-2*angle);
    const hoop=assembly("Basket and backboard","basketball-goal",[0,.03,s*14],[2,4,3.8]);
    hoop(0,1.72,s*.7,.19,3.44,.19,steel,true);
    hoop(0,3.4,-s*.24,.14,.14,1.88,steel);
    hoop(0,3.46,-s*1.2,1.83,1.08,.085,chalk,true);
    hoop(0,3.28,-s*1.25,.64,.48,.02,"#c24925");
    hoop(0,3.28,-s*1.27,.55,.39,.02,chalk);
    hoop(0,3.05,-s*1.29,.13,.05,.2,"#ed5429");
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8,x=.225*Math.cos(a),z=.225*Math.sin(a)-s*1.575;
      hoop(x,3.05,z,.09,.04,.09,"#e54d22");
      if(i%2===0)hoop(x,2.86,z,.015,.35,.015,chalk);
    }
  }
  surface("Tennis apron",37,0,36,36,"#448371");
  for(const x of [28.5,45.5]){
    surface("Tennis court",x,0,10.97,23.77,"#387aab",.038);
    const paint=assembly("Doubles and service lines","tennis-lines",[x,.046,0],[11.1,.025,24]);
    for(const s of [-1,1]){
      for(const lineX of [4.115,5.485])paint(s*lineX,.004,0,.075,.006,23.77,chalk);
      paint(0,.004,s*11.885,10.97,.006,.08,chalk);
      paint(0,.004,s*6.4,8.23,.006,.075,chalk);
    }
    paint(0,.004,0,.075,.006,12.8,chalk);
    const net=assembly("Tennis net","tennis-net",[x,.04,0],[13,1.08,.11]);
    for(const s of [-1,1])net(s*6.4,.54,0,.085,1.08,.1,steel,true);
    for(let i=-50;i<=50;i++)net(i*.126,.48,0,.022,.96,.022,steel);
    for(let i=1;i<9;i++)net(0,i*.11,0,12.8,.019,.024,steel);
    net(0,.96,0,12.8,.055,.055,chalk);
  }
  for(const s of [-1,1]){
    const stop=assembly("Tennis backstop","tennis-backstop",[37,.03,s*16.8],[35,3,.1]);
    for(let i=-5;i<=5;i++)stop(i*3.4,1.5,0,.085,3,.085,steel,true);
    for(let j=1;j<=10;j++)stop(0,j*.295,0,34,.035,.035,steel);
  }
  for(const x of [-13.7,12.75])for(const z of [-13,0,13]){
    const bed=makePieceObject(pieceById("plant-bed")!,"bed","Court garden",[x,.01,z],0);
    bed.size=[3.8,.82,z===0?10:5];
    push(bed);
    if(z===0)prop("street-tree",x,z,x*9);
  }
  for(const x of [-19,16])for(const s of [-1,1]){
    const [left,right]=x<0?[-22,-10.5]:[10.5,19];
    for(const [a,b] of [[left,x-1.3],[x+1.3,right]])surface("Court entry",(a+b)/2,s*9,b-a,2.6,path);
    for(const z of [2.8,6.3])prop("stage-prop-166",x<0?-16.1:13.2,s*z,x<0?90:-90);
    prop("stage-prop-219",x<0?-16.4:17.95,s*14,90);
  }
  return items;
}
