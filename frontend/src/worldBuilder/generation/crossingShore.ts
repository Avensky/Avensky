import { pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";
import { grassStyles } from "./grass.ts";
import { landSurvey } from "./landSurvey.ts";

export type Shoreline = "Marina" | "Wooded" | "Open";

const zinc="#b7c2be", teal="#216772", steel="#324e58", gold="#e5aa46";

// The keeper's cabin is one movable object. Its solid foundation and enclosed
// watch room leave the paved strip along the channel open to pedestrians.
function watchHouse(side:number) {
  const cabin=colliderBox("quay-house-"+side,"bridge-house",[side*44,-.16,side*19],[7,9,8],"#9a9184",side<0?180:0);
  cabin.name="Bridge keeper’s house";
  cabin.parts[0].size=[.84,.54,.83];
  cabin.parts[0].position[1]=.27;
  function part(x:number,y:number,z:number,w:number,h:number,d:number,color:string,solid=false){
    cabin.parts.push({shape:"box",position:[x/7,y/9,z/8],size:[w/7,h/9,d/8],solid,color});
  }
  part(0,.28,0,6.12,.56,6.85,steel);
  part(0,4.91,0,7.7,.36,8.65,zinc,true);
  part(0,5.5,0,6.38,.85,7.25,teal,true);
  part(0,6.92,0,6.16,2.03,7.03,"#406574",true);
  part(0,7.69,0,6.21,.35,7.07,"#789699");
  part(0,8.08,0,7.65,.3,8.6,steel,true);
  part(0,8.29,0,7.58,.15,8.53,gold);
  part(0,8.48,0,6.9,.27,7.96,teal);
  part(.95,8.92,1.12,2.15,.67,1.5,zinc);
  part(-2,10.08,2.5,.095,3,.095,steel);
  part(-2,11.6,2.5,.25,.23,.25,"#f9744a");
  for(const s of [-1,1]){
    for(let i=-2;i<=2;i++){
      part(3.1*s,6.94,1.73*i,.14,2.12,.15,zinc);
      part(1.54*i,6.94,3.53*s,.13,2.12,.14,zinc);
    }
    part(0,2.64,s*3.34,2.3,1,.1,steel);
    part(0,3.28,s*3.54,2.68,.15,.66,teal);
    part(2.95*s,1.44,0,.13,2.65,1.64,teal);
    part(3*s,2.95,0,1.46,.16,2.22,zinc);
  }
  for(const y of [4.18,4.42])part(0,y,0,6.01,.12,6.78,gold);
  return cabin;
}

// The strip between x=32 and x=38 replaces the original solid land edge.
// Nothing projects into the 64 m ship lane, even below the water line.
function quay(items:LayoutObject[],side:number,a:number,b:number,guard:boolean) {
  const z=(a+b)/2, d=b-a, yaw=side<0?180:0;
  const wall=colliderBox("quay-face-"+items.length,"quay-wall",[side*35.22,-9,z],[5.56,8.84,d],"#827e74",yaw);
  wall.name="Concrete seawall";
  if(guard)wall.parts.push({shape:"box",position:[-.448,1.059,0],size:[.054,.118,1],color:steel});
  wall.parts.push({shape:"box",position:[-3/5.56,.69/8.84,0],size:[.44/5.56,1.38/8.84,1],color:"#425253"});
  items.push(wall);
  if(!guard)return;
  const walk=colliderBox("quay-walk-"+items.length,"sidewalk",[side*35.22,-.16,z],[5.56,.16,d],"#c0b7a5",yaw);
  walk.name="Harbor walk";
  walk.parts.push({shape:"box",position:[-.302,1.03,0],size:[.055,.08,1],color:"#d3a763",solid:false});
  items.push(walk);
}

function shoreSlope(items:LayoutObject[],side:number,a:number,b:number) {
  const n=Math.ceil((b-a)/9), cliff:V3[][]=[], verge:V3[][]=[];
  // Share the crest between stone and turf. Its profile depends on world Z
  // so adjacent patches agree, including when their row spacing differs.
  const row=(points:V3[])=>side<0?points.reverse():points;
  for(let i=0;i<=n;i++){
    const z=a+(b-a)*i/n, wave=Math.sin(z*.071+side*4)+.57*Math.cos(z*.133+side);
    const fade=Math.min(1,(Math.abs(z)-60)/24,(560-Math.abs(z))/22);
    const top:V3=[side*(36.5+wave*.82),-.16+fade*(1.08+.68*wave),z];
    cliff.push(row([[32*side,-9,z],[32*side,-7.83,z],
      [side*(33.2+.68*wave),-5.4+.88*Math.sin(z*.17),z],top]));
    verge.push(row([top,[side*40,top[1]+fade*(.95+.8*Math.cos(z*.09+side)),z],[side*43,-.16,z]]));
  }
  const slope=terrainPatch("quay-bluff-"+items.length,"Tidal rocks",cliff,"#726b60","terrain-grid","dirt");
  const lip=terrainPatch("quay-verge-"+items.length,"Grassy headland",verge,"#638345","terrain-grid","grass");
  items.push(slope,lip);
  // Close the exposed end of the shell where the basin widens.
  if(a===-560 || b===560){
    const cap=colliderBox("quay-end-"+items.length,"quay-footing",[side*35,-9,a===-560?a+.1:b-.1],
      [6,8.84,.2],"#666355");
    cap.name="Breakwater end";
    items.push(cap);
  }
  const floor=landSurvey([slope,lip]);
  let seed=65429+side*219+a;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let z=a+9;z<b-9;z+=22+random()*40){
    const count=2+Math.floor(random()*4);
    for(let j=0;j<count;j++){
      const v=Math.min(b-2,z+j*3.6-6+random()*2),x=side*(35+random()*1.6),scale=1.6+random()*3.2;
      const rock=colliderBox("quay-rock-"+items.length,"scenic-rock",[x,floor(x,v)!-scale*.48,v],
        [scale,scale*(.7+random()*.55),scale*1.56],["#706d66","#65625c","#868271"][j%3],random()*30-15,false);
      rock.name="Sea rock";
      items.push(rock);
    }
    const x=side*(39+random()*2);
    const tree=colliderBox("quay-pine-"+items.length,"scenic-pine",[x,floor(x,z)!-.25,z],
      [5,8+random()*7,5],"#395d43",random()*360,false);
    tree.name="Shore pine";
    items.push(tree);
  }
}

function garden(items:LayoutObject[],side:number,z:number,wild:boolean) {
  const x=side*81;
  const rows=Array.from({length:5},(_,j)=>Array.from({length:5},(_,i):V3=>[
    x+(i-2)*19, i*j===0||i===4||j===4?-.24:.32+(wild?3.3:1.1)*(1+Math.sin(i*7+j+z))*.5, z+(j-2)*17]));
  const bed=terrainPatch("quay-garden-"+items.length,"Shore planting",rows,wild?"#607548":"#73884e","terrain-grid","grass");
  items.push(bed);
  const floor=landSurvey([bed]);
  const style=wild?grassStyles.meadow:grassStyles.lawn;
  const lawn=colliderBox("quay-grass-"+items.length,"scenic-grass-grid-lush",
    [x,floor(x,z)!,z],[48,style.height,47],style.color,0,false);
  lawn.name="Waterside grass";
  items.push(lawn);
  for(let i=0;i<(wild?11:6);i++){
    const u=x+Math.round(29*Math.sin(z+i*1.7)),v=z+Math.round(22*Math.cos(i*3.9+z));
    const tree=colliderBox("quay-grove-"+items.length,wild?"scenic-pine":"street-tree",[u,floor(u,v)!-.17,v],
      [4+i%3,7+i%5+(wild?4:0),4+i%3],["#355e43","#527441","#678542"][i%3],i*53,false);
    tree.name=wild?"Bluff pine":"Quayside tree";
    items.push(tree);
  }
}

export function crossingShore(wild:boolean) {
  const items:LayoutObject[]=[];
  for(const side of [-1,1]){
    quay(items,side,-11,11,false);
    items.push(watchHouse(side));
    for(const direction of [-1,1]){
      const ends=wild?[11,60,300,560]:[11,60,180,300,430,560];
      for(let i=1;i<ends.length;i++){
        const a=direction>0?ends[i-1]:-ends[i],b=direction>0?ends[i]:-ends[i-1];
        if(wild && i>1)shoreSlope(items,side,a,b);
        else quay(items,side,a,b,true);
      }
      for(const d of wild?[28,52]:[28,52,101,161,221,281,341,401,461,521]){
        const p=pieceById("harbor-lamp")!;
        items.push({id:"quay-lamp-"+items.length,name:p.label,piece:p.id,position:[37.4*side,0,d*direction],
          size:[...p.size],parts:structuredClone(p.parts),yaw:side*90,color:p.color,locked:false,solid:p.solid!==false});
      }
      for(const d of [93,207,323,493])garden(items,side,d*direction,wild);
      for(const d of [35,49]){
        const tree=colliderBox("quay-tree-"+items.length,"street-tree",[44*side,-.16,d*direction],
          [4.8,8,4.8],"#5a7841",d*4,false);
        tree.name="Promenade tree";
        items.push(tree);
      }
    }
  }
  return items;
}
