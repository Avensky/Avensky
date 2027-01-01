import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial, SRGBColorSpace } from "three";
import type { RoadSign } from "./roadSigns.ts";

type Panel=Exclude<RoadSign,{kind:"post"}>;
const green="#006346", blue="#1754a3", white="#fafbf3", ink="#171b1c";
export const plateDepth=(site:Panel)=>site.kind==="street" || site.kind==="stop" || site.kind==="no-left-or-u" ? .045 : .14;
const key=(site:Panel)=>{
  switch(site.kind) {
    case "stop": case "no-left-or-u": return site.kind;
    case "street": return "street "+(site.color??"green")+" "+site.text;
    case "guide": return site.text+" "+site.arrows;
    case "exit": return site.number+" "+site.text+" "+(site.distance??"only");
    case "gore": return "gore "+site.number;
  }
};

function paint(ctx:CanvasRenderingContext2D,site:Panel,w:number,h:number) {
  ctx.textBaseline="middle";
  ctx.textAlign="center";
  function label(text:string,x:number,y:number,size:number,width:number,color=white) {
    ctx.fillStyle=color;
    ctx.font="bold "+size+"px Arial, sans-serif";
    ctx.fillText(text,x,y,width);
  }
  function arrow(x:number,y:number,angle:number,size:number,color=white) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.scale(size,size);
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.moveTo(-.13,-.5);
    for(const [a,b] of [[.13,-.5],[.13,0],[.46,0],[0,.5],[-.46,0],[-.13,0]]) ctx.lineTo(a,b);
    ctx.fill();
    ctx.restore();
  }
  if(site.kind==="stop") {
    ctx.beginPath();
    for(let j=0;j<8;j++) {
      const a=(j+.5)*Math.PI/4;
      ctx.lineTo(w/2+Math.cos(a)*w*.521,h/2+Math.sin(a)*h*.521);
    }
    ctx.closePath();
    ctx.fillStyle="#c32127"; ctx.fill();
    ctx.lineWidth=6; ctx.strokeStyle=white; ctx.stroke();
    label("STOP",w/2,h*.53,h*.36,w*.83);
    return;
  }
  if(site.kind==="no-left-or-u") {
    ctx.fillStyle=white;
    ctx.fillRect(0,0,w,h);
    ctx.strokeStyle=ink;
    ctx.lineWidth=4;
    ctx.beginPath();
    ctx.roundRect(5,5,w-10,h-10,10);
    ctx.stroke();
    ctx.scale(w,h);
    ctx.lineWidth=.065;
    ctx.beginPath();
    ctx.moveTo(.65,.79);
    ctx.lineTo(.65,.40);
    ctx.arc(.51,.40,.14,0,Math.PI,true);
    ctx.lineTo(.37,.435);
    ctx.moveTo(.65,.61);
    ctx.lineTo(.34,.61);
    ctx.stroke();
    ctx.fillStyle=ink;
    ctx.beginPath();
    ctx.moveTo(.22,.61);
    ctx.lineTo(.37,.51);
    ctx.lineTo(.37,.71);
    ctx.closePath();
    ctx.moveTo(.37,.52);
    ctx.lineTo(.27,.40);
    ctx.lineTo(.47,.40);
    ctx.fill();
    ctx.strokeStyle="#ca2028";
    ctx.lineWidth=.075;
    ctx.beginPath();
    ctx.arc(.5,.5,.408,0,2*Math.PI);
    ctx.moveTo(.21,.21);
    ctx.lineTo(.79,.79);
    ctx.stroke();
    return;
  }
  ctx.fillStyle=site.kind==="street" && site.color==="blue"?blue:green;
  ctx.fillRect(0,0,w,h);
  ctx.strokeStyle=white;
  ctx.lineWidth=4;
  ctx.beginPath();
  ctx.roundRect(6,6,w-12,h-12,9);
  ctx.stroke();
  if(site.kind==="street") {
    label(site.text,w/2,h*.54,h*.70,w*.9);
  } else if(site.kind==="gore") {
    label("EXIT",w/2,h*.27,h*.32,w*.84);
    label(site.number,w*.32,h*.71,h*.34,w*.43);
    arrow(w*.72,h*.67,-3*Math.PI/4,h*.37);
  } else if(site.kind==="exit") {
    ctx.strokeRect(w*.64,6,w*.36-6,h*.233);
    label("EXIT "+site.number,w*.815,h*.155,h*.19,w*.31);
    label(site.text,w/2,h*.48,h*.34,w*.89);
    if(site.distance) label(site.distance,w/2,h*.80,h*.22,w*.8);
    else {
      ctx.fillStyle="#ffcf29";
      ctx.fillRect(9,h*.665,w-18,h*.335-9);
      label("EXIT",w*.27,h*.83,h*.255,w*.34,ink);
      label("ONLY",w*.73,h*.83,h*.255,w*.34,ink);
      arrow(w/2,h*.818,0,h*.224,ink);
    }
  } else {
    label(site.text,w/2,h*.335,h*.426,w*.88);
    for(let j=0;j<site.arrows;j++) arrow(w*(j+.5)/site.arrows,h*.745,0,h*.288);
  }
}

// Share repeated names within one streamed group. Leave gutters to
// prevent a neighbouring name bleeding into a distant mip level.
export function signLettering(sites:RoadSign[]) {
  const panels=sites.filter((s):s is Panel=>s.kind!=="post");
  const cells=new Map<string,{x:number;y:number;w:number;h:number;site:Panel}>();
  const width=1024;
  let x=0,y=0,line=0;
  for(const site of panels) {
    if(cells.has(key(site))) continue;
    const square=site.kind==="stop" || site.kind==="gore" || site.kind==="no-left-or-u";
    const w=square?256:512,h=site.kind==="street"?128:256;
    if(x+w>width) { x=0; y+=line; line=0; }
    cells.set(key(site),{x:x+4,y:y+4,w:w-8,h:h-8,site});
    line=Math.max(line,h);
    x+=w;
  }
  if(!cells.size) return;
  const canvas=document.createElement("canvas");
  canvas.width=width;
  canvas.height=y+line;
  const ctx=canvas.getContext("2d");
  if(!ctx) return;
  for(const {x,y,w,h,site} of cells.values()) {
    ctx.save(); ctx.translate(x,y);
    paint(ctx,site,w,h);
    ctx.restore();
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=4;
  const positions:number[]=[],uv:number[]=[];
  for(const site of panels) {
    const [cx,cy,cz]=site.position;
    const cell=cells.get(key(site))!;
    const inset=site.kind==="stop"?.94:site.kind==="street"?.95:.975;
    for(const yaw of site.kind==="street" && site.both ? [site.yaw,site.yaw+Math.PI] : [site.yaw]) {
      const sin=Math.sin(yaw),cos=Math.cos(yaw);
      for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
        const a=(u-.5)*site.width*inset, b=(v-.5)*site.height*(site.kind==="street"?.88:.96);
        const offset=plateDepth(site)/2+.006;
        positions.push(cx+cos*a+sin*offset,cy+b,cz-sin*a+cos*offset);
        uv.push((cell.x+cell.w*u)/width,1-(cell.y+cell.h*(1-v))/canvas.height);
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new Float32BufferAttribute(uv,2));
  const mesh=new Mesh(geometry,new MeshBasicMaterial({map,toneMapped:false,alphaTest:.45,
    polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-1}));
  mesh.name="Street and freeway lettering";
  return {mesh,dispose(){mesh.removeFromParent(); geometry.dispose(); mesh.material.dispose(); map.dispose();}};
}
