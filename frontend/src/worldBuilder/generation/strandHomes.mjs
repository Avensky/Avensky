import {slips as roads} from './strandPlan.mjs';

// Exterior scenery for the residential fingers of the Cays. Dimensions
// are in vehicle metres. Local +Z runs from the kerb to the private dock.
// All homes in a loaded group share the waterfront's three draw batches.
const finishes=[
  // Stucco, windows, roof, fascia and wood.
  ['#f4e5ce','#365566','#ae583d','#e8c8a2','#85543d'],
  ['#e5ece9','#386271','#94a5a9','#f8f3e4','#a5724d'],
  ['#f5d7b3','#40515d','#bd6944','#f9e9d1','#65473f'],
  ['#e1d8ca','#2e5461','#616465','#f2ede0','#855f46'],
  ['#e6ded0','#334f5d','#995641','#e6d7bf','#476465'],
  ['#f3f0e6','#345668','#a2a5a2','#494f50','#af7958'],
];

function residence(parts,site){
  const {x,z,y,width,depth,angle,group,n,front,back,homeWidth:w,top}=site;
  const c=Math.cos(angle),s=Math.sin(angle),mirror=n%4<2?1:-1;
  const [wall,glass,tile,fascia,wood]=finishes[n%finishes.length];
  const flat=n%2===1, frame=flat?'#363e40':'#fff5df', paving=n%3?'#cbbba5':'#d0c9ba';
  const pos=(u,h,v)=>[x+mirror*u*c+s*v,y+h,z-mirror*u*s+c*v];
  function box(u,h,v,w,b,d,color,detail=0,part,shape='box'){
    parts.push({shape,group,detail,position:pos(u,h,v),size:[w,b,d],color,yaw:angle,part});
  }
  function tri(a,b,c,color,detail=0){
    parts.push({shape:'triangle',group,detail,points:[pos(...a),pos(...b),pos(...c)],color});
  }
  function quad(a,b,c,d,color,detail=0){
    tri(a,b,c,color,detail);
    tri(a,c,d,color,detail);
  }
  function palm(u,v,h){
    box(u,h*.5,v,.35,h,.35,'#8d745b',0,'palm','cylinder');
    box(u,h-.52,v,.53,1.08,.53,'#65603b',1,undefined,'cylinder');
    for(let i=0;i<9;i++){
      const a=i*2.4+n+.5*v,r=1.92+Math.cos(i*5)*.36;
      const dx=Math.cos(a),dz=Math.sin(a);
      const tip=[u+dx*r,h-.45+Math.sin(4*i)*.76,v+dz*r];
      const elbow=[u+.48*dx*r,h+.42+.45*Math.sin(i*4),v+.48*dz*r];
      const l=[elbow[0]+dz*.37,elbow[1]-.08,elbow[2]-dx*.37];
      const rgt=[elbow[0]-dz*.37,elbow[1]-.08,elbow[2]+dx*.37];
      const palette=['#4f7143','#62854a','#799448','#516f36'];
      tri([u,h,v],l,rgt,palette[i%4],i<6?0:1);
      tri(l,tip,rgt,palette[(i+1)%4],i<6?0:1);
    }
  }
  function roof(u,v,h,w,d){
    box(u,h,v,w,.23,d,fascia);
    if(flat){
      box(u,h+.16,v,w-.46,.12,d-.46,tile,0,'terrace');
      for(const t of [-1,1]){
        box(u,h+.23,v+t*(d/2-.095),w,.27,.19,fascia,1);
        box(u+t*(w/2-.095),h+.23,v,.19,.27,d,fascia,1);
      }
      return;
    }
    // Four slopes meet at a capped hip, with the ridge along the long axis.
    const e=h+.12,rise=Math.min(w,d)*.205;
    const a=[u-w/2,e,v-d/2],b=[u+w/2,e,v-d/2],g=[u+w/2,e,v+d/2],j=[u-w/2,e,v+d/2];
    const dx=Math.max(.02,(w-d)/2),dz=Math.max(0,(d-w)/2);
    const p=[u-dx,e+rise,v-dz],q=[u+dx,e+rise,v+dz];
    if(w>=d){
      quad(a,p,q,b,tile);tri(b,q,g,'#a2533f');quad(g,q,p,j,tile);tri(j,p,a,'#ba694a');
    }else{
      tri(a,p,b,tile);quad(b,p,q,g,'#a2533f');tri(g,q,j,tile);quad(j,q,p,a,'#ba694a');
    }
    box(u,e+rise,v,2*dx+.13,.14,2*dz+.13,'#ce7b54',1,'ridge');
  }
  function glazing(u,h,v,w,b,face,panes){
    box(u,h,v,w,b,.08,glass,0,'window');
    box(u,h-.5*b,v+.04*face,w+.2,.095,.22,frame,1);
    for(let i=0;i<=panes;i++)box(u-w/2+w*i/panes,h,v+.054*face,.074,b,.058,frame,1);
    box(u,h+.31*b,v+.055*face,w,.046,.055,frame,2);
  }

  const mid=(front+back)/2;
  const d=back-front,garage=-w/2+3.6,foyer=garage+5.34;
  const firstFloor=3.24;
  // Two full-size parking bays between the pavement and the double door.
  box(0,.016,depth/2,width-.035,.032,depth-.05,'#809861',0,'lawn');
  box(garage,.048,front/2,6.72,.054,front,paving,0,'driveway');
  box(foyer,.055,front/2,1.48,.06,front,'#d8c8b1',1);
  for(const t of [1,2,3]){
    box(garage,.079,t*front/4,6.68,.008,.025,'#a69e8e',2);
  }
  box(garage,.079,front/2,.036,.008,front,'#a69e8e',2);
  box(0,firstFloor/2,mid,w,firstFloor,d,wall,0,'villa');
  box(garage,1.35,front-.08,6.12,2.62,.18,wood,0,'garage');
  box(garage,2.18,front-.185,5.68,.35,.042,glass,1);
  for(let k=-2;k<=2;k++)box(garage+1.14*k,2.18,front-.215,.07,.36,.04,wood,2);
  for(let k=1;k<=5;k++)box(garage,.08+k*.34,front-.181,6.08,.027,.028,'#694b3a',2);
  box(foyer,1.26,front-.074,1.36,2.46,.16,flat?'#866347':'#3d686b',1);
  box(foyer+.43,1.1,front-.188,.065,.65,.055,'#e4ce98',2);
  box(foyer,2.68,front-.5,2.1,.16,1.25,wood,1);
  if(w>11.7)glazing((foyer+.96+w/2)/2,1.67,front,w/2-foyer-1.24,1.43,-1,2);
  glazing(.22,1.44,back,w-2.38,2.45,1,5);
  box(0,firstFloor,mid,w+.4,.23,d+.42,fascia,1);
  // Recessed upper storey and a step in the roofline on the street face.
  const inset=flat?1.15:1.45,sw=w-inset-1.2, rear=flat?back-.95:back-.45;
  const upFront=front+(n%3===0?1.65:.72), upMid=(upFront+rear)/2;
  const offset=(inset-1.2)/2;
  box(offset,(top+firstFloor)/2,upMid,sw,top-firstFloor,rear-upFront,wall);
  for(const t of [-1,1]){
    glazing(offset+t*sw*.25,firstFloor+1.47,upFront,sw*.31,1.62,-1,2);
    glazing(offset+t*sw*.25,firstFloor+1.43,rear,sw*.414,2.19,1,3);
    for(const v of [mid-d*.17,mid+d*.17]){
      box(t*w/2,1.82,v,.1,1.19,d*.187,glass,1);
      box(t*sw/2+offset,firstFloor+1.49,v,.1,1.42,d*.202,glass,1);
    }
  }
  roof(offset,upMid,top,sw+1.08,rear-upFront+1.05);
  if(!flat){
    roof(garage,front+.27,firstFloor+.15,7.14,1.5);
    box(w/2-.91,top-.22,mid+.91,.86,2.4,.97,wall,1);
    box(w/2-.91,top+.96,mid+.91,1.08,.13,1.14,tile,1);
  }else{
    box(-sw*.24,top+.31,upMid,sw*.34,.15,(rear-upFront)*.48,'#344c5f',1);
    box(offset,firstFloor+2.66,upFront-.32,sw-.42,.15,.96,wood,1);
  }
  // A shaded terrace, wraparound rails and alternating gardens at the water.
  box(0,.067,depth-3.65,w+.86,.085,7.11,paving,0,'patio');
  box(offset,firstFloor+.015,back-.02,sw+.6,.23,2.87,fascia);
  for(const t of [-1,1]){
    box(offset+sw*.47*t,firstFloor/2,back+1.12,.23,firstFloor,.23,flat?wood:wall,1);
    box(offset+sw*.48*t,firstFloor+.59,back+.13,.07,.96,2.36,'#758687',2);
  }
  box(offset,firstFloor+1.03,back+1.31,sw,.075,.086,frame,1);
  for(let k=-2;k<=2;k++)box(offset+k*sw*.24,firstFloor+.59,back+1.31,.083,.96,.084,frame,1);
  if(n%4!==2){
    box(-1.12,.16,depth-3.24,w*.51,.15,3.5,'#efeada',0,'pool-rim');
    box(-1.12,.244,depth-3.24,w*.51-.47,.033,3.04,n%2?'#45c7c3':'#40b1c6',0,'pool');
    for(let k=0;k<3;k++)box(-1.12+w*.255-.42-k*.26,.268,depth-3.24,.25,.02,2.91,'#8dd5d4',2);
  }else{
    box(-1.34,.19,depth-3.65,5.6,.2,3.08,wood,1);
    for(const u of [-3.91,1.23])for(const v of [depth-2.31,depth-4.97])
      box(u,1.43,v,.16,2.6,.16,wood,1);
    for(let k=-6;k<=6;k++)box(-1.34+.44*k,2.74,depth-3.65,.27,.16,3.53,wood,1);
    box(-1.34,.57,depth-3.62,2.74,.64,.84,'#fdecd0',2);
  }
  for(const v of [depth-4.34,depth-3.34]){
    box(w*.32,.27,v,2,.27,.77,'#f9f4e3',1);
    box(w*.32+.84,.49,v,.34,.2,.73,n%2?'#518b96':'#b26851',2);
  }
  const edge=width/2;
  box(edge-.36,.54,mid+.7,.66,1.03,d+3.9,'#4d6a38',1);
  box(edge-1.32,.43,front-1.42,2.37,.72,1.52,'#566f40',1);
  palm(edge-1.98,2.85,6.7+n%5*.83);
  if(n%3===1)palm(-edge+1.66,depth-2.03,7.67);

  // The quay is continuous. Twin posts and a short sloped gangway lead
  // down to a floating private landing, leaving the middle channel clear.
  const pierH=.45-y;
  box(0,-y*.5,depth-.035,width,1.64,.32,'#9a9287',0,'seawall');
  box(0,.16,depth-.055,width,.16,.49,'#eee0c9',1);
  quad([2.42,.25,depth-.32],[3.79,.25,depth-.32],[3.79,pierH,depth+2.59],[2.42,pierH,depth+2.59],wood);
  box(-.02,pierH-.13,depth+3.15,11.74,.27,1.32,'#c09f79',0,'pontoon');
  for(const u of [-5.67,5.65]){
    box(u,-y+.24,depth+3.14,.26,1.86,.26,'#585654',1,undefined,'cylinder');
    box(u,-y+1.19,depth+3.14,.28,.1,.28,'#faf6e6',2,undefined,'cylinder');
  }
  if(n%5!==0){
    const half=3.82+n%3*.27,dir=n%2===0?1:-1;
    const hue=['#467481','#385672','#eedfc3','#875852'][n%4];
    const hull=[[-.98,-.88],[.27,-1.17],[.76,-.66],[1,0],[.76,.66],[.27,1.17],[-.98,.88]];
    const rim=hull.map(([u,v])=>[half*u*dir,.73+.12*u-y,depth+5.33+v]);
    const foot=hull.map(([u,v])=>[half*u*dir*.86,-y-.11,depth+5.33+.81*v]);
    for(let i=0;i<rim.length;i++){
      const k=(i+1)%rim.length;
      tri(rim[i],rim[k],[0,.73-y,depth+5.33],'#f3efe3');
      quad(rim[i],rim[k],foot[k],foot[i],hue);
    }
    box(0,.94-y,depth+5.33,3.24,.59,1.93,'#f7f4eb',0,'boat');
    box(-dir*.24,1.46-y,depth+5.33,2.63,.49,1.76,glass,1);
    box(-dir*.24,1.75-y,depth+5.33,2.91,.14,1.98,flat?'#fbf6ef':hue,1);
    box(-dir*2.48,.9-y,depth+5.33,1.28,.29,1.4,'#bb9569',1);
    if(n%4===1){
      box(dir*1.31,5.06-y,depth+5.33,.079,8.69,.079,frame,0,'mast');
      box(-dir*.42,2.33-y,depth+5.33,3.53,.18,.22,'#47617c',1);
    }
  }
}

const group='cays',y=1.04,width=18,depth=27.5;
function plots(){
  const sites=[];
  for(const [i,centre] of roads.entries())for(const direction of [-1,1]){
    for(let k=0;k<6;k++){
      const n=i*11+(direction<0?5:0)+[0,3,1,4,2,5][k];
      const x=38.5+width*k,z=centre+direction*3.5,angle=direction<0?Math.PI:0;
      const front=6.5+n%3*.28,back=depth-7.2;
      const homeWidth=width-2.8,top=6.22+(n%3)*.16;
      sites.push({x,z,y,width,depth,angle,group,n,front,back,homeWidth,top});
    }
  }
  return sites;
}

export function strandHomeBlocks(){
  return plots().map(({x,z,angle,front,back,homeWidth,top})=>({
    x,z:z+Math.cos(angle)*(front+back)/2,width:homeWidth,depth:back-front,
    height:top,yaw:angle,
  }));
}

export function strandHomes(lots,streets){
  const parts=[];
  for(const [i,site] of plots().entries())if(!lots||lots.has(i))residence(parts,site);
  for(const [i,centre] of roads.entries()){
    if(streets&&!streets.has(i))continue;
    // Aprons are level with the road. A low, gently rounded turning
    // pocket covers the dead end, with a clear line through its throat.
    const end=130.25,point=i=>[end+6.75*Math.cos(i*Math.PI/14),1.134,centre+6.75*Math.sin(i*Math.PI/14)];
    for(let i=0;i<28;i++)parts.push({shape:'triangle',group,detail:0,part:'court',
      points:[[end,1.134,centre],point(i+1),point(i)],color:'#777877'});
    for(const dir of [-1,1]){
      parts.push({shape:'box',group,detail:0,part:'walk',position:[72.5,1.088,centre+dir*4.15],
        size:[104,.084,1.33],yaw:0,color:'#dfd5c0'});
      for(let i=0;i<21;i++)parts.push({shape:'box',group,detail:2,
        position:[21.7+i*5,1.131,centre+dir*4.15],size:[.026,.006,1.3],yaw:0,color:'#968f83'});
    }
  }
  return parts;
}
