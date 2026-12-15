// Visual instancing only. The physical yard, quay, member berths and moving
// fleet remain owned by the coast and marina generators. Box coordinates are
// centres, angles rotate about +Y, and detail levels are additive.
const apron = 1.15;
const paints = ['#f4f2e8','#ecebe5','#f1f1ed','#f2f0e8','#d7dad9','#fbfaf3',
  '#ecebe6','#dce2e4','#abb2b8','#878f94','#4b5867','#425c79','#333943','#943932'];
const cargo = ['#985744','#b57a43','#3c6671','#6b7a62','#a54c40','#526980'];

function sequence(seed) {
  return () => ((seed = Math.imul(seed,1664525) + 1013904223 >>> 0) / 4294967296);
}

export function sweetwaterPort() {
  const pieces=[];
  let group='yard';
  function box(x,y,z,w,h,d,color,detail=0,yaw=0,part) {
    const value={shape:'box',position:[x,y,z],size:[w,h,d],yaw,color,detail,group};
    if(part)value.part=part;
    pieces.push(value);
  }
  function pole(x,y,z,r,h,color,detail=1) {
    pieces.push({shape:'cylinder',position:[x,y,z],size:[r*2,h,r*2],yaw:0,color,detail,group});
  }
  function panel(a,b,c,d,color,detail=1) {
    for(const points of [[a,b,c],[a,c,d]])pieces.push({shape:'triangle',points,color,detail,group});
  }
  // Heights for objects resting on the level terminal are above finished grade.
  const yard=(x,y,z,...args)=>box(x,apron+y,z,...args);
  const chalk='#e6e1cd', glass='#415564', metal='#6a7171';
  const random=sequence(55439);

  // Three export blocks interspersed with clear transverse access lanes.
  // Short paint runs of the same colour read as factory delivery batches.
  function vehicle(x,z,dir,paint) {
    const tall=random()<.22;
    const w=tall?1.88:1.76, d=4.05+random()*.44, h=tall?1.05:.86;
    const cab=tall?2.84:2.37, top=h+(tall ? .63 : .54);
    const mid=z-.2*dir;
    yard(x,.032,z,1.98,.027,d+.13,'#55595a',1);
    for(const side of [-1,1])yard(x,.31,z+side*.307*d,w+.045,.56,.58,'#2d3134',2);
    yard(x,(h+.28)/2,z,w,h-.28,d,paint,0,0,'staged-car');
    yard(x,(h+top)/2,mid,w-.19,top-h,cab-.76,glass);
    yard(x,top,mid,w-.21,.10,cab-.72,paint,0);
    for(const side of [-1,1]){
      const a=mid+side*cab*.5,b=a-side*.39;
      panel([x-w*.45,apron+h,a],[x+w*.45,apron+h,a],
        [x+w*.43,apron+top,b],[x-w*.43,apron+top,b],glass);
      yard(x+side*(w/2-.091),(h+top)/2,mid,.045,top-h,.11,paint,2);
      yard(x+side*w*.34,h-.14,z-dir*d*.502,.36,.14,.038,'#a54539',2);
    }
  }
  function staging(x0,z0,columns,rows,phase) {
    const w=columns*2.55, mx=x0+w/2;
    for(let row=0;row<rows;row++){
      const z=z0+row*5.12,dir=row%2===0?1:-1;
      yard(mx,.005,z,w,.01,5.115,row%2===0?'#95928b':'#a29f95',1);
      yard(mx,.019,z+dir*2.50,w,.014,.07,chalk,1);
      for(let i=0;i<=columns;i++){
        yard(x0+2.55*i,.019,z,.07,.014,5.06,chalk,1);
        if(i===columns || random()<(i>columns-4?.42:.13))continue;
        const paint=paints[(phase+row*3+Math.floor(i/4)+Math.floor(random()*3))%paints.length];
        vehicle(x0+2.55*(i+.5)+random()*.17-.085,z+random()*.22-.11,dir,paint);
      }
    }
  }
  staging(169,718.4,12,2,5);
  staging(169,735,12,2,0);
  staging(169,750.5,12,2,2);
  staging(170,777.5,21,2,10);
  staging(170,793.1,21,2,2);
  for(const z of [712,729,745.3,773,788]){
    for(let x=174;x<228;x+=7)yard(x,.025,z,3.7,.012,.11,chalk,2);
  }

  group='terminal';
  function warehouse(x,z,w,d,h) {
    const eave=apron+h;
    yard(x,h/2,z,w,h,d,'#c6bfb0',0,0,'warehouse');
    yard(x,h-.52,z,w+.07,.38,d+.07,'#75898f',1);
    yard(x,.42,z,w+.13,.84,d+.13,'#8a857c',1);
    yard(x,h+.06,z,w+.62,.16,d+.62,'#dbd6c7');
    for(let i=1;i<w/1.5;i++){
      const u=x-w/2+i*1.5;
      box(u,eave+.17,z,.055,.08,d+.52,'#ede9dc',2);
      for(const s of [-1,1])yard(u,h*.48,z+s*d/2,.07,h*.93,.12,'#e0d8c9',2);
    }
    for(let k=1;k<d/4;k++){
      const v=z-d/2+k*4;
      for(const s of [-1,1])yard(x+s*w/2,h*.48,v,.12,h*.95,.15,'#dad5c9',1);
      const edge=x+w/2;
      yard(edge,1.98,v,.14,3.96,3.06,'#546069',1);
      yard(edge+.075,2.01,v,.07,3.32,2.69,'#9da7a8',2);
      yard(edge+.46,4.04,v,1,.12,3.22,'#77878a',1);
      for(const side of [-1,1])pole(edge+.38,apron+.51,v+side*1.55,.09,1.02,'#eeb34a',2);
    }
    for(const dz of [-d*.27,d*.16]){
      for(const dx of [-w*.23,w*.23])yard(x+dx,h+.41,z+dz,1.6,.55,2.7,'#adafa8',1);
      yard(x,h+.24,z+dz,1,.17,d*.27,'#97a7ab',1);
    }
  }
  warehouse(197,692,30,23,6.4);
  warehouse(214,735,15,33,5.6);
  // The gate road narrows to one lane between the ramp pier and the
  // marina cut. Its painted surface follows the actual access grade.
  const asphalt='#696e70';
  yard(233.5,.009,738.5,9,.018,121,asphalt,0,0,'service-road');
  for(let z=681;z<799;z+=6){
    for(const x of [233.37,233.63])yard(x,.031,z,.10,.014,3.2,'#e7bf60',1);
    yard(237.59,.031,z,.11,.014,Math.min(5.98,2*(799-z)),chalk,1);
    if(Math.abs(z-705)>5&&Math.abs(z-757)>5&&Math.abs(z-786)>5)
      yard(229.41,.031,z,.11,.014,Math.min(5.98,2*(799-z)),chalk,1);
  }
  const ease=t=>t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
  function lane(z,edge,inset=0,lift=0) {
    const x=233.5+19.0*ease((z-799)/31);
    const half=4.5-2.25*ease((z-799)/18);
    const drop=Math.min(.35,Math.max(0,(z-817)*.35/24),Math.max(0,(z-820)*.042));
    return [x+edge*(half-inset),apron+.018+lift-drop,z];
  }
  for(let z=799;z<847;z++){
    panel(lane(z,-1),lane(z+1,-1),lane(z+1,1),lane(z,1),asphalt,0);
    for(const edge of [-1,1])panel(lane(z,edge,.35,.02),lane(z+1,edge,.35,.02),
      lane(z+1,edge,.46,.02),lane(z,edge,.46,.02),chalk);
  }
  for(let k=0;k<8;k++)yard(229.86+k*1.04,.033,711,.52,.017,2.12,chalk,2);
  for(const [x,z] of [[179.8,682],[166.5,718],[202,726],[166.6,762],[201.6,752],
    [166.7,790],[215,812],[227,681],[227,720],[227,750],[227,781],[227,812]]){
    pole(x,apron+.5,z,.29,1,'#aaa594',1);
    pole(x,apron+5,z,.091,10,metal,0);
    yard(x,10,z,1.74,.10,.09,metal,1);
    for(const dx of [-.7,.7]){
      yard(x+dx,10.12,z,.52,.20,.75,'#575d5d',1);
      yard(x+dx,10,z,.44,.04,.69,'#fff0bb',2);
    }
  }

  function container(x,bottom,z,color) {
    yard(x,bottom+1.25,z,6.0,2.5,2.41,color,0,0,'freight-box');
    for(const s of [-1,1]) {
      yard(x,bottom+2.46,z+1.20*s,6,.09,.09,'#c8b89c',1);
      for(let i=-2.8;i<3;i+=.55)yard(x+i,bottom+1.22,z+1.215*s,.09,2.38,.04,color,2);
      for(const dz of [-.56,.56])yard(x+3*s,bottom+1.22,z+dz,.09,2.3,.09,'#b5b5a8',2);
    }
  }
  for(let i=0;i<4;i++)for(let j=0;j<2;j++) {
    const x=185+6.27*i, z=808.5+2.69*j;
    container(x,0,z,cargo[(i*2+j)%6]);
    if(i+j!==2)container(x,2.5,z,cargo[(i+j+4)%6]);
  }
  for(let j=0;j<4;j++)container(215.8,0,685+3.2*j,cargo[j]);
  for(let i=0;i<5;i++){
    const z=722.5+i*5.8;
    yard(225.2,1.79,z,5.85,2.45,2.47,i===2?'#768992':'#e6e4da',1);
    for(const end of [-1,1])yard(225.2+end*2,.4,z,.73,.8,2.45,'#393d41',1);
  }

  group='rail';
  yard(197,.045,766,60,.09,3.8,'#847e76');
  for(let x=167.48;x<227;x+=.78)yard(x,.12,766,.24,.11,2.59,'#645547',2);
  for(const side of [-1,1])yard(197,.20,766+.73*side,60,.09,.11,'#b3b2a9',1);
  for(let i=0;i<4;i++){
    const x=175.5+i*13.75;
    yard(x,1.11,766,13.71,.42,2.4,'#504b47',0,0,'railcar');
    for(const dx of [-4.4,4.4])yard(x+dx,.59,766,2.21,.72,1.97,'#343738',1);
    yard(x,2.86,766,13.23,3.1,2.87,i===1?'#9e9480':'#b7b3a9');
    yard(x,4.47,766,13.33,.19,2.97,'#d5d0c3');
    for(const s of [-1,1]){
      yard(x,2.8,766+s*1.44,13.21,.29,.07,'#817f7c',1);
      for(let dx=-6.5;dx<=6.5;dx+=1.3)yard(x+dx,2.86,766+s*1.46,.10,3.1,.10,'#cdc8bc',2);
    }
  }

  group='marina';
  const slipRandom=sequence(1930);
  const canvas=['#274663','#355565','#506c7d','#96b6be','#b4aca0','#884844'];
  function boat(x,z,dir,length,width,kind) {
    // All hulls point away from the head walk. A low transom and a raised
    // V bow share a tapered deck, with the painted boot stripe at the water.
    const beam=width/2, half=length/2;
    const pt=(u,y,t)=>[x+dir*u*beam,y,z+dir*t*half];
    const hull=slipRandom()<.86?'#eeeae0':'#557389';
    const shade=canvas[Math.floor(slipRandom()*canvas.length)];
    const waterline=[[-.72,-.92],[.72,-.92],[.9,.32],[.57,.67],[0,.91],[-.57,.67],[-.9,.32]];
    const side=waterline.map(([u,t])=>pt(u*1.10,.62+.14*t,t*1.08));
    const wet=waterline.map(([u,t])=>pt(u*.89,-.12,t));
    box(x,.02,z-dir*.075*length,width*.61,.30,length*.65,'#3d5968',0,0,'moored-hull');
    for(let i=0;i<side.length;i++){
      const j=(i+1)%side.length;
      panel(wet[i],wet[j],side[j],side[i],hull,0);
      pieces.push({shape:'triangle',points:[side[i],side[j],pt(0,.62,0)],color:'#fffdf1',detail:0,group});
    }
    const cockpit=z-dir*.24*length;
    box(x,.605,cockpit,width*.63,.09,length*.29,'#ae8961',1);
    box(x,.83,z+dir*.01*length,width*.73,.46,length*.32,'#f6f3e6');
    if(kind==='sail'){
      box(x,1.036,z,width*.74,.15,length*.29,glass,1);
      box(x,1.136,z,width*.77,.058,length*.33,'#f8f5e9',1);
      const height=length*1.33;
      pole(x,.62+height/2,z+dir*.081*length,.042,height,'#dedacd',0);
      box(x,1.64,z-dir*.115*length,.15,.20,length*.386,shade,1);
      box(x,.66,cockpit,width*.44,.18,length*.19,shade,1);
      box(x,height*.59,z+dir*.081*length,width*.7,.05,.063,'#eeece4',1);
    }else{
      const cabin=kind==='cruiser';
      const roof=cabin?1.81:1.39;
      box(x,(roof+1.05)/2,z,width*.68,roof-1.05,length*.28,glass,1);
      box(x,roof,z,width*.79,.12,length*.35,cabin?'#fffef6':shade);
      for(const s of [-1,1])box(x+s*width*.295,.84,cockpit,.094,.47,length*.265,'#e4e3d8',2);
      if(cabin) {
        box(x,2.01,z,width*.5,.30,length*.16,shade,1);
        pole(x+dir*.27,2.39,z,.026,1.1,'#dedacd',2);
        box(x,.88,cockpit,width*.60,.105,length*.21,shade,2);
      }else{
        box(x,.69,cockpit,width*.41,.13,length*.15,'#e6dbc3',2);
        box(x,.47,z-dir*.493*length,.39,.64,.33,'#34424b',1);
      }
    }
    for(const side of [-1,1])pole(x+side*.48*width,.48,z-.14*dir*length,.071,.41,'#c5d5dc',2);
  }
  // A north pontoon anchors the new row. Its short return meets the
  // quayside. The two existing walkable spines stay in their exact slots.
  box(232.4,.40,836,28.8,.64,1.68,'#b5a385');
  box(246.64,.40,842.32,1.18,.64,10.96,'#b5a385');
  box(247.325,.40,848.40,2.55,.64,1.20,'#b5a385');
  for(const spine of [836,857,889]){
    for(let x=221.57;x<247;x+=7.01){
      pole(x,.52,spine-.67,.12,1.4,'#5c605b',1);
      pole(x,1.24,spine-.67,.125,.09,'#e3e4dd',2);
    }
    for(const dir of [-1,1]) {
      // Six registered starter craft and their fingers already fill the
      // outer halves of the two original pontoons. Use only empty slots.
      const occupied=(spine===857&&dir===-1)||(spine===889&&dir===1);
      if(occupied){
        // The high flyover has a pier beside the northern member walk.
        for(const x of [226.45,234.77,244.5]){
          const length=spine===857?5.9:4.0;
          boat(x,spine+dir*(1.45+length*.5),dir,length,1.92,'open');
        }
        continue;
      }
      for(let i=0;i<4;i++){
        const x=221.57+7.01*i, length=spine===836?5.5:7.65;
        const halfWalk=spine===836 ? .84 : 1;
        box(x,.415,spine+dir*(halfWalk+length*.5),.55,.4,length,'#baa685',0,0,'finger');
        pole(x,.46,spine+dir*(length+.87),.12,1.42,'#4b5557',1);
        pole(x,1.2,spine+dir*(length+.87),.125,.10,'#e7e2cb',2);
        for(const side of [-1,1]){
          const u=x+1.76*side;
          const size=length*(.84+.15*slipRandom());
          const s=slipRandom();
          const kind=s<.37?'sail':s<.77?'cruiser':'open';
          boat(u,spine+dir*(1.5+size/2),dir,size,2.02+slipRandom()*.37,kind);
        }
      }
    }
  }
  return pieces;
}
