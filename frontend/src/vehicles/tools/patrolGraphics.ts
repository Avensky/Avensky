import { CanvasTexture, SRGBColorSpace, type Texture } from "three";

const graphics=new WeakMap<Texture,{model:string;map:CanvasTexture}>();

// Original Avensky artwork in the two cars' existing UV islands. Draw at
// delivery resolution, so type, pinstripes and shield edges stay crisp.
export function patrolGraphics(model:string, source:Texture) {
  if (typeof document==="undefined" || !source.image || !["enforcer","interceptor"].includes(model)) return;
  const cached=graphics.get(source);
  if(cached?.model===model)return cached.map.clone();
  const interceptor=model==="interceptor";
  const canvas=document.createElement("canvas");
  canvas.width=2048;
  canvas.height=interceptor ? 1024 : 2048;
  const ctx=canvas.getContext("2d");
  if(!ctx)return;
  ctx.scale(2048/768,2048/768);
  // Night Pursuit has a graphite field, reflective silver and copper.
  // Harbor Patrol uses deep blue, ivory doors and a two-tone waterline.
  const ink=interceptor?"#10151d":"#082337", silver=interceptor?"#d5e2eb":"#f8f6e9";
  const gold=interceptor?"#ff8546":"#eab85c", tide="#079994";
  function box(x:number,y:number,w:number,h:number,color:string){
    ctx!.fillStyle=color;
    ctx!.fillRect(x,y,w,h);
  }
  function title(text:string,x:number,y:number,w:number,h:number,color:string,mirror=false,slant=0){
    if(!ctx)return;
    ctx.save();
    ctx.font="900 100px Arial, sans-serif";
    const size=ctx.measureText(text);
    const height=size.actualBoundingBoxAscent+size.actualBoundingBoxDescent;
    ctx.translate(mirror?x+w:x,y+h);
    ctx.transform((mirror?-1:1)*w/Math.max(size.width,1),0,slant,h/Math.max(1,height),0,0);
    ctx.fillStyle=color;
    ctx.fillText(text,0,-size.actualBoundingBoxDescent);
    ctx.restore();
  }
  function badge(x:number,y:number,r:number){
    if(!ctx)return;
    ctx.save();ctx.translate(x,y);ctx.scale(r,r);
    ctx.beginPath();
    for(let i=0;i<14;i++){
      const a=i*Math.PI/7, d=i%2?.69:1;
      ctx.lineTo(Math.sin(a)*d,-Math.cos(a)*d);
    }
    ctx.closePath();ctx.fillStyle=gold;ctx.fill();
    ctx.beginPath();ctx.arc(0,0,.6,0,Math.PI*2);ctx.fillStyle=ink;ctx.fill();
    ctx.strokeStyle=silver;ctx.lineWidth=.025;ctx.stroke();
    ctx.strokeStyle=gold;ctx.lineWidth=.046;
    ctx.beginPath();ctx.arc(0,0,.51,Math.PI*1.12,Math.PI*1.88);ctx.stroke();
    title("AV",-.38,-.24,.76,.34,silver);
    title("POLICE",-.39,.18,.78,.13,gold);
    ctx.restore();
  }
  box(0,0,768,768,ink);
  if(interceptor){
    box(0,0,491,110,"#202c3c");box(0,108,151,56,"#202c3c");
    box(0,102,491,4,silver);box(0,108,491,2,gold);
    badge(64,81,60);badge(589,59,57);
    title("A V E N S K Y",165,13,282,15,gold);
    title("POLICE",161,37,296,43,silver,false,-.15);
    box(166,90,202,3,gold);box(374,90,76,3,silver);
    title("POLICE",203,129,245,33,silver);
    title("INTERCEPTOR",542,161,213,15,gold);
    title("911",670,229,88,32,silver);title("817",634,335,123,34,silver);
    for(const [x,w] of [[11,44],[67,22],[101,10],[695,28]]){
      ctx.save();ctx.translate(x,x>600?7:180);ctx.transform(1,0,-.26,1,34,0);
      box(0,0,w,126,x===67||x===695?gold:silver);ctx.restore();
    }
    for(const y of [188,279]){
      box(242,y,326,6,gold);box(242,y+9,326,2,silver);
    }
    title("SAN DIEGO",271,211,299,17,gold);
    title("SAN DIEGO",265,301,301,16,gold,true);
    box(122,328,112,56,silver);badge(177,355,25);
    // All lower fascia triangles share this sample near the atlas edge.
    box(415,368,39,16,"#090c11");
  }else{
    for(const [y,reverse] of [[25,false],[344,true]] as const){
      // The rocker and mirror islands sit beside the door. The lower
      // intake recess pinches at y=130. End both stripes above the fold.
      box(103,y-6,323,126,silver);
      box(103,y+109,323,6,tide);
      box(103,y+117,323,3,gold);
      title("A V E N S K Y",reverse?192:215,y+13,156,13,ink,reverse);
      title("POLICE",reverse?179:190,y+33,204,60,ink,reverse,reverse?.02:-.02);
    }
    title("POLICE",327,256,100,26,silver);
    title("DIAL 9-1-1",542,257,119,23,silver);
    badge(380,631,54);
    for(let i=0;i<10;i++){
      const x=[36,86,138,36,88,143,36,86,141,193][i];
      const row=i<3?0:i<6?1:2;
      title(String((i+1)%10),x,593+row*56,16,24,silver);
      title(String((i+1)%10),x+575,593+row*56,16,24,silver);
    }
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.flipY=source.flipY;
  map.wrapS=source.wrapS;map.wrapT=source.wrapT;map.channel=source.channel;
  map.offset.copy(source.offset);map.repeat.copy(source.repeat);
  map.center.copy(source.center);map.rotation=source.rotation;
  graphics.set(source,{model,map});
  return map.clone();
}
