import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

type Triangle=(color:string,a:V3,b:V3,c:V3)=>void;

// All dimensions are relative to the saved bed. The curb, walks and tree
// colliders remain independent of the detail level and the flower count.
export function islandGarden(item:LayoutObject,low:boolean,tri:Triangle) {
  const [w,h,d]=item.size, tau=Math.PI*2, n=low?32:72;
  const sails=item.piece==="circle-garden-sails", pool=item.piece==="circle-garden-pool";
  const palms=item.piece==="circle-garden-palms";
  const pt=(a:number,r:number,y:number):V3=>[w*.5*r*Math.cos(a),h*y,d*.5*r*Math.sin(a)];
  const quad=(color:string,a:V3,b:V3,c:V3,e:V3)=>{
    tri(color,a,b,c);
    tri(color,a,c,e);
  };
  function band(color:string,r:number,y:number,s:number,z:number){
    for(let i=0;i<n;i++){
      const a=i*tau/n,b=(i+1)*tau/n;
      quad(color,pt(a,r,y),pt(b,r,y),pt(b,s,z),pt(a,s,z));
    }
  }
  function drum(r:number,base:number,top:number,wall:string,cap:string){
    band(wall,r,base,r,top);
    for(let i=0;i<n;i++)tri(cap,[0,h*top,0],pt((i+1)*tau/n,r,top),pt(i*tau/n,r,top));
  }
  if(sails || pool){
    drum(.395,0,.075,"#b19778","#dfcfb7");
    drum(.36,.075,.093,"#ede1c9","#42999d");
    drum(.22,.093,.143,"#b8a281","#f3e7d2");
    if(sails){
      // Three folded blades with a different rake and height. A bright
      // leading edge keeps the silhouette legible from each road.
      for(let k=0;k<3;k++){
        const sail=(t:number,q:number)=>pt(k*tau/3+1.55*t+.97*q,
          .045+(.17+.24*Math.sin(t*Math.PI))*(1-t*.9)*q,.143+t*(.838-k*.14));
        const steps=low?8:22;
        for(let j=0;j<steps;j++)for(let l=0;l<5;l++){
          const a=j/steps,b=(j+1)/steps,r=l/5,s=(l+1)/5;
          quad(l===4?"#f5aa46":["#fdf3d9","#17787d","#db583b"][k],
            sail(a,r),sail(a,s),sail(b,s),sail(b,r));
        }
      }
    }else{
      drum(.194,.143,.155,"#38949f","#52b8be");
      for(let j=0;j<3;j++){
        const r=.13-.034*j,base=.155+j*.115;
        drum(.038,base,base+.093,"#aa8152","#efcf9b");
        drum(r,base+.093,base+.115,"#ecd4af","#55b9c4");
        band("#b5eeee",r,base+.107,r+.016,base);
      }
    }
  }
  // A continuous clipped hedge around the bed, with low, curved planting
  // sweeps inside it. Leave the full paved apron free in both detail levels.
  band("#59773b",.845,.008,.942,.008);
  band("#374e2b",.942,.008,.928,.014+.25/h);
  band("#79944a",.928,.014+.25/h,.853,.014+.25/h);
  band("#476333",.853,.014+.25/h,.845,.008);
  const seed=(i:number)=>.5+.5*Math.sin(173.45*i+3.79);
  function mound(a:number,r:number,size:number,color:string,base=0){
    const [x,y,z]=pt(a,r,base), m=low?5:8;
    const ring=(i:number,scale:number,lift:number):V3=>{
      const angle=i*tau/m+a, l=scale*size*(.86+.2*seed(i+a));
      return [x+l*w*.5*Math.cos(angle),y+lift*size*w*.5,z+l*d*.5*Math.sin(angle)];
    };
    for(let i=0;i<m;i++){
      const u=ring(i,.68,.61),v=ring(i+1,.68,.61);
      quad(color,ring(i,1,0),u,v,ring(i+1,1,0));
      tri(color,u,[x,y+.45*size*w,z],v);
    }
  }
  if(item.piece==="circle-garden-cove"){
    drum(.84,0,.004,"#755337","#896347");
    drum(.175,.004,.068,"#897460","#dcc4a5");
    // Stagger three folded bronze fins. A pair of pale waves crosses their faces.
    for(let j=-1;j<=1;j++){
      const x=j*.044*w, top=(.96-.17*Math.abs(j)+.07*j)*h;
      for(const side of [-1,1]){
        const z=side*d*.056;
        quad(side<0?"#7e4225":"#b46a38",[x,top,0],[x,.068*h,0],
          [x+.021*w,.068*h,z],[x+.021*w,top-.18*h,z]);
      }
    }
    for(const side of [-1,1])for(const y of [.33,.44]){
      const wave=(i:number,lift:number):V3=>[(i/20-.5)*.27*w,h*(y+lift+.042*Math.sin(i*.57)),side*.062*d];
      for(let i=0;i<20;i++)quad("#f3ede0",wave(i,0),wave(i+1,0),wave(i+1,.052),wave(i,.052));
    }
    for(let i=0;i<29;i++)mound(i*2.4,.25+.51*seed(i*3),.034+.048*seed(i),["#c6ac8b","#e2d5bb","#ab9a8b"][i%3],.004);
    return;
  }
  const swirls=palms?2:pool?4:3;
  for(let k=0;k<swirls;k++){
    const center=(t:number)=>k*tau/swirls+(palms?3.8:1.55)*t;
    const radius=(t:number)=>sails||pool?.44+t*.36:.09+t*.71;
    const length=low?12:32;
    for(let j=0;j<length;j++){
      const leaf=(t:number,side:number)=>pt(center(t),radius(t)+side*(.021+.06*Math.sin(t*Math.PI)),.006);
      const a=j/length,b=(j+1)/length;
      quad("#775941",leaf(a,-1),leaf(b,-1),leaf(b,1),leaf(a,1));
      const t=(j+.5)/length, angle=center(t), r=radius(t);
      mound(angle,r,.033+seed(j)*.023,["#41643b","#82a248","#497744","#98a95d"][j%4],.006);
      if(!low){
        mound(angle,r+.046,.025+seed(j+3)*.016,palms?"#e5c799":"#5a813d",.006);
        for(let i=0;i<4;i++)mound(angle+.05*seed(i+j),r-.015+.037*seed(i*13+j),.011,
          ["#f5bd37","#ef8053","#f4e3b3","#c96179"][k],.006+.016*w/h);
      }
    }
  }
  if(!sails && !pool)for(let j=0;j<7;j++)mound(j*2.4,j*.027,.08+.04*seed(j),j%2?"#bba17d":"#92826c");
}
