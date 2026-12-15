// South Bay distance scenery in installed game metres. These are sightlines
// from the water, independent of the collision surface and the navigation map.
const rad=Math.PI/180;
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);


function hash(i) {
  let a=Math.imul(i ^ 38765,0x45d9f3b);
  a=Math.imul(a^(a>>>16),0x45d9f3b);
  return ((a^(a>>>16))>>>0)/4294967296;
}
function noise(x) {
  const n=Math.floor(x);
  return mix(hash(n),hash(n+1),ease(x-n))-.5;
}
const hex=rgb=>'#'+rgb.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');

// Broad passes and a more pointed summit just north of the Sweetwater
// valley. Angles run from north to south about the river mouth. Varying
// the radius as well as the azimuth gives the spurs real parallax.
const ranges=[
  {radius:3280,steps:6,columns:230,base:[155,163,188],contrast:22,
    peaks:[[-109,0],[-96,134],[-79,130],[-54,200],[-41,153],[-30,179],[-17,139],
      [-10,198],[1,146],[12,210],[25,174],[35,137],[51,191],[70,105],[86,0]]},
  {radius:2620,steps:11,columns:433,base:[117,129,159],contrast:38,
    peaks:[[-109,0],[-93,56],[-86,96],[-69,87],[-51,145],[-42,107],[-36,114],[-29,145],
      [-25,177],[-22,215],[-19,170],[-16,154],[-11,127],[-8,155],[-5,121],[0,108],
      [5,124],[11,164],[17,183],[21,199],[25,189],[29,177],[34,148],[38,110],
      [43,138],[56,97],[64,73],[77,68],[86,0]]},
  {radius:1640,steps:5,columns:200,base:[123,129,133],contrast:22,
    peaks:[[-109,0],[-95,28],[-73,34],[-52,60],[-38,32],[-29,56],[-21,63],[-7,22],
      [3,37],[13,44],[22,31],[33,63],[45,23],[56,32],[68,42],[86,0]]},
];
// Tiny, desaturated walls and roof planes sit on the nearer foothill
// facets. A broken edge of trees and roofs keeps the valley floor legible
// when it is beyond the street streaming radius.
function terraces(out,a,b,key){
  const emit=(p,q,r,color)=>out.push({shape:'triangle',points:[p,q,r],color,group:'ridge',detail:0});
  const point=(t,h,depth=0)=>{
    const [x,y,z]=a.map((v,i)=>mix(v,b[i],t));
    const length=Math.hypot(x-210,z-947);
    return [x+depth*(x-210)/length,y+h,z+depth*(z-947)/length];
  };
  for(let j=0;j<2;j++){
    const seed=key*2+j;
    if(hash(seed*7)<.25)continue;
    const t=j*.49+.02,r=t+.27+.16*hash(seed*11);
    const height=3+4*hash(seed*31);
    if(hash(seed*23)<.26){
      emit(point(t,-1),point(r,-1),point((t+r)/2,height+3),'#626f71');
      continue;
    }
    const wall=hash(seed*3)>.42?'#a9a8a1':'#9d9b95';
    const roof=hash(seed*19)>.67?'#998981':'#727b83';
    const p=point(t,height),q=point(r,height);
    const e=point(t,height+2,5),f=point(r,height+2,5);
    emit(point(t,-1),point(r,-1),p,wall);emit(point(r,-1),q,p,wall);
    emit(p,q,e,roof);emit(q,f,e,roof);
  }
}
function mountains(out) {
  for(const [layer,{radius,steps,columns,base,contrast,peaks}] of ranges.entries()){
    const face=(a,b,c,light)=>{
      const color=hex(base.map((v,i)=>v+light*(i===2?.68:1)));
      out.push({shape:'triangle',points:[a,b,c],color,group:'ridge',detail:0});
    };
    let left,index=1;
    for(let i=0;i<=columns;i++){
      const col=i===0||i===columns?i:i+.44*noise(i*2.6);
      const t=mix(-109,86,col/columns);
      while(t>peaks[index][0])index++;
      const [u,h]=peaks[index-1],[v,k]=peaks[index];
      const slope=(t-u)/(v-u),seed=t+layer*223;
      const top=mix(h,k,mix(slope,ease(slope),.23));
      const depth=radius+88*noise(seed/6)+44*noise(seed/2);
      const a=t*rad;
      const row=[];
      for(let j=0;j<=steps;j++){
        const f=(j===0||j===steps?j:j+.50*noise(i*17+j*3))/steps;
        const r=depth*mix(.69,1,f);
        // Smaller ravines branch off the long gullies away from the summit.
        const g=seed+7*noise(seed/13)*(1-f);
        const coarse=noise(g/4.5+f*.9);
        const fine=noise(g/1.7+f*2)+.48*noise(g/.74+f*3.2);
        const fold=(coarse*.45+fine*.18)*Math.sin(Math.PI*f);
        const height=top*(f*.76+.24*f*f+fold+.12*f*noise(seed/2.8)+.073*f*noise(seed/.83));
        const angle=a+rad*(195/columns)*.63*noise(j*4.6);
        row.push([210+Math.cos(angle)*r,height-4,947+Math.sin(angle)*r]);
      }
      // The live layer fades without writing depth, so emit the crest
      // before the nearer foothills within each angular strip as well.
      if(left)for(let j=steps;j>0;j--){
        const a=left[j-1],b=left[j],c=row[j-1],d=row[j];
        const cross=(d[1]-b[1]+c[1]-a[1])/(2*depth*195*rad/columns);
        const steep=(b[1]-a[1]+d[1]-c[1])/(2*depth*.31/steps);
        const light=contrast*(.65*Math.tanh(cross*4)+.20*Math.tanh(steep*4)
          +.23*noise(j*.68+seed)-.29+.28*j/steps);
        const grain=contrast*.18*noise(i*437+j);
        face(a,c,b,light+grain);
        face(b,c,d,light-grain);
        if(layer===2 && j>1 && t>-94 && t<71 && noise(seed/6+j*137)>-.31)
          terraces(out,b,d,i*100+j);
      }
      left=row;
    }
  }
}

function building(out,group,x,z,yaw=0) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const point=([u,y,v])=>[x+c*u+s*v,y,z-s*u+c*v];
  const box=(u,y,v,w,h,d,color,detail=0,shape='box')=>
    out.push({shape,position:point([u,y+h/2,v]),size:[w,h,d],yaw,color,group,detail});
  const triangle=(a,b,c,color)=>out.push({shape:'triangle',points:[a,b,c].map(point),color,group,detail:0});
  return {box,triangle};
}

// In the live district the real tricity models own these footprints. Only
// the standalone view, which has no asset loader, needs the installed group.
// Ground X, Z, width, roof height, depth, base height. Axis-aligned extents
// include the ninety-degree rotations of East Village and the Horton blocks.
const installed=[
  [53,-50,23.86,48.18,31.18,7.06],[81,-53,32.04,68.08,22.38,7.06],
  [104,-48,13.61,38.06,26.05,7.06],[107,11,22.38,67.51,32.04,6.49],
  [133,14,24.32,32.76,23.64,6.49],[135,91,19.36,26.41,25.41,4.15],
  [-2.02,14.53,10.8,29.36,15.46,0],[46.14,-2.23,10.8,29.93,15.46,0],
  [-2.02,31.3,15.26,20.21,11.68,0],[46.14,14.53,15.26,20.64,11.68,0],
  [62.9,79.46,15.03,17.33,15.46,0],[14.74,96.22,15.03,17.42,15.46,0],
];
// Distant fill across the Embarcadero and behind downtown, set back from
// the signalized East Village junctions, airport and marina approaches.
const skyline=[
  [-114,-17,11,21,14],[-95,-14,14,38,17],[-76,-2,12,43,15],[-60,-20,12,23,11],
  [-41,-8,17,56,18],[-109,4,18,14,11],[-51,10,15,19,10],
  [-16,-154,12,48,17],[4,-143,13,42,12],[49,-184,15,59,12],[130,-185,16,45,18],
];
function towers(out,list,group){
  for(const [i,[x,z,w,roof,d,foot=0]] of list.entries()){
    const {box}=building(out,group,x,z);
    const core=['#66909e','#7594ac','#56798b','#879aa8','#6693a9'][i%5];
    const stone=['#e6dfcf','#c7d1d4','#b9b4ad','#ced1cf'][i%4];
    const shoulder=roof*.90;
    box(0,-1,0,w,foot+4,d,stone);
    box(0,foot+3,0,w*.93,shoulder-foot-3,d*.93,core);
    box(w*.07,shoulder,0,w*.73,roof-shoulder,d*.79,stone);
    box(-w*.31,foot,0,w*.14,roof-foot-1,d*.995,stone);
    box(w*.15,roof,0,w*.43,1+i%3,d*.42,core);
    for(let y=foot+6;y<shoulder;y+=3.8)box(0,y,0,w*.95,.48,d*.96,stone,1);
    if(roof>37)box(w*.17,roof,0,.38,4+i%4,.38,'#e1e3dc',1,'cylinder');
    if(i%3===1)box(w*.35,foot,0,w*.07,shoulder-foot,d*.98,stone,1);
  }
}
function coronado(out){
  // A long white hotel with clay roofs above the concave ocean beach.
  const resort=building(out,'coronado',-278,378,-.50);
  const {box,triangle}=resort;
  box(0,.6,0,47,7.8,10,'#eee4cd');
  box(0,4.1,0,47.6,.43,10.5,'#989ca0');
  box(0,7.5,0,47.6,.43,10.5,'#989ca0');
  for(const side of [-1,1]){
    const a=[-24,8.4,side*5.7],b=[24,8.4,side*5.7],c=[-24,11.4,0],d=[24,11.4,0];
    const roof=(p,q,r,color)=>side<0?triangle(q,p,r,color):triangle(p,q,r,color);
    roof(a,b,c,'#bb5c40');roof(b,d,c,'#b65238');
    roof([24*side,8.4,-5.7],[24*side,11.4,0],[24*side,8.4,5.7],'#eee4cd');
    for(let x=-22;x<=22;x+=2)box(x,2.6,side*5,.72,4.5,.42,'#61717b',1);
  }
  for(const [x,z,y,r] of [[-10,3,14,5.8],[19,2,11,3.2],[-21,-2,11,3.2]]){
    box(x,.5,z,r*1.75,y-.5,r*1.75,'#eee4d7',0,'cylinder');
    box(x,y-1.8,z,r*1.78,1.1,r*1.78,'#696f70',0,'cylinder');
    const e=i=>[x+r*Math.cos(i*Math.PI/6),y,z+r*Math.sin(i*Math.PI/6)];
    for(let j=0;j<12;j++)triangle(e(j+1),e(j),[x,y+r*1.25,z],j<5?'#c46548':'#a44231');
    box(x,y+r,z,.19,r*.98,.19,'#f3efe4',1,'cylinder');
  }
  for(const [x,z,n] of [[-340,347,6],[-230,370,3],[-235,392,3],[-234,415,2],[-287,329,7]]){
    for(let i=0;i<n;i++){
      const {box}=building(out,'coronado',x+i*12+4,z+.8*noise(x+i),0);
      const h=3+hash(x*7+i)*6;
      box(0,.8,0,9,h,8,i%2?'#dcccb6':'#e4ddd1');
      box(0,h+.8,0,9.4,.8,8.7,i%3?'#a46c56':'#7f8187');
      box(0,h*.60,4,7,1,.3,'#708da0',1);
    }
  }
}
function bStreet(out) {
  const {box}=building(out,'fleet',-148.44,-35.5);
  box(0,-.31,0,36.25,1.45,10.7,'#434957');
  box(0,1.14,0,35.5,1.1,11,'#edf2f2');
  for(let i=0;i<3;i++){
    box(-.85,2.24+i*.89,0,31-i*2,.58,9.6-i*.3,'#768795');
    box(-.85,2.82+i*.89,0,31-i*2,.31,9.8-i*.3,'#fbf8ec');
  }
  box(-6,4.91,0,4.2,1.73,2.4,'#434e60');
}

export function sweetwaterHorizon(){
  const out=[];
  mountains(out);
  towers(out,skyline,'downtown');
  towers(out,installed,'installed');
  coronado(out);
  bStreet(out);
  return out;
}
