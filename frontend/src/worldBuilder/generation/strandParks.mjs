import { strandTrack } from './strandPlan.mjs';

// Both parks share the existing coastal scenery batches.
// Heights below are relative to the finished surface, in game metres.
const grade=1.04;
const line='#f8f3dc',stain='#a26542',steel='#364f50',sand='#dac59f';
const turn=2*Math.PI;
const point=([x,y,z])=>[x,grade+y,z];
export function strandParks(){
  const parts=[],group='parks';
  let seed=24513;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  function box(x,y,z,w,h,d,color,detail=0,part='',yaw=0){
    parts.push({group,shape:'box',position:point([x,y,z]),size:[w,h,d],color,detail,yaw,part});
  }
  function post(x,z,y,h,r,color,detail=1,part=''){
    parts.push({group,shape:'cylinder',position:point([x,y+h/2,z]),size:[2*r,h,2*r],color,detail,yaw:0,part});
  }
  function tri(a,b,c,color,detail=0,part=''){
    parts.push({group,shape:'triangle',points:[a,b,c].map(point),color,detail,part});
  }
  function quad(a,b,c,d,...style){
    tri(a,b,c,...style);tri(a,c,d,...style);
  }
  const trailEdge=strandTrack().map(([x,y,z,nx,nz])=>[x+1.9*nx,y-grade,z+1.9*nz]);
  function trailJoin(z){
    const k=trailEdge.findIndex(p=>p[2]>=z),a=trailEdge[k-1],b=trailEdge[k];
    const t=(z-a[2])/(b[2]-a[2]);
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,z];
  }
  function entrance(z,rest,width,y){
    walk([[trailJoin(z)[0],z],...rest],width,y,true);
  }
  function walk(nodes,width,y,fromTrail=false){
    // Snap both corners of the entrance to the actual east pavement edge.
    // Round each corner before offsetting the shared pairs of path edges.
    const path=[nodes[0]];
    for(let i=1;i<nodes.length-1;i++){
      const a=nodes[i-1],b=nodes[i],c=nodes[i+1];
      const inset=p=>Math.min(.42,5.5/Math.hypot(p[0]-b[0],p[1]-b[1]));
      const back=inset(a),forward=inset(c);
      for(let j=0;j<=5;j++){
        const t=j/5;
        path.push(b.map((v,k)=>v+back*(a[k]-v)*(1-t)**2+forward*(c[k]-v)*t*t));
      }
    }
    path.push(nodes.at(-1));
    let last;
    for(const [i,[x,z]] of path.entries()){
      const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
      const dx=b[0]-a[0],dz=b[1]-a[1],s=width*.5/Math.hypot(dx,dz);
      const row=fromTrail&&i===0 ? [trailJoin(z+width/2),trailJoin(z-width/2)]
        : [-s,s].map(q=>[x+q*dz,y,z-q*dx]);
      if(last)quad(last[0],row[0],row[1],last[1],sand,0,fromTrail&&i===1?'trail-join':'footpath');
      last=row;
    }
  }
  function bench(x,z,side=1){
    for(const dx of [-.73,.73]){
      box(x+dx,.25,z,.10,.5,.48,steel,1);
      box(x+dx,.66,z+.23*side,.06,.51,.065,steel,2);
    }
    box(x,.5,z,2.04,.09,.51,stain,1, 'bench');
    box(x,.81,z+.23*side,2.04,.28,.06,stain,1);
  }
  function shelter(x,z){
    // Open-sided cedar pavilions with a shallow folded, scalloped roof.
    post(x,z,0,.075,4.6,'#c5b69a',0,'picnic-pad');
    const edge=i=>[x+4.6*Math.cos(turn*i/8),3.14,z+4.6*Math.sin(turn*i/8)];
    for(let i=0;i<8;i++){
      const a=edge(i),b=edge(i+1);
      tri(b,a,[x,4.58,z],i%2?'#397474':'#548783',0,'pavilion');
      quad(a,b,[b[0],2.96,b[2]],[a[0],2.96,a[2]],'#e1be89',1);
      if(i%2)post(x+.86*(a[0]-x),z+.86*(a[2]-z),0,3.4,.115,'#725641',0);
    }
    post(x,z,4.45,.32,.17,'#985738',1);
    for(const dz of [-1.27,1.27]){
      box(x,.85,z+dz,2.45,.11,.86,stain,1,'picnic-table');
      for(const s of [-1,1]){
        box(x,.54,z+dz+.86*s,2.45,.08,.34,'#b5794e',1);
        box(x+.8*s,.435,z+dz,.11,.72,1.81,steel,1);
      }
    }
  }
  function palm(x,z,height){
    const theta=random()*turn;
    post(x,z,0,height,.185,'#846548',0,'palm');
    post(x,z,height-1.12,1.38,.35,'#675036',0);
    for(let k=0;k<5;k++)post(x,z,1.0+k*1.08,.08,.195,'#695239',2);
    // Bent blades in two staggered whorls, with darker hanging leaves.
    for(let k=0;k<13;k++){
      const a=theta+k*2.4,ct=Math.cos(a),st=Math.sin(a);
      const high=k>=8,l=high?1.95+random()*.72:2.8+random()*.62;
      const up=high?1.86:.72+random()*.22;
      const leaf=(r,b,h)=>[x+ct*r-st*b,height+h,z+st*r+ct*b];
      const root=leaf(0,0,0),tip=leaf(l,0,high?1.07:-.52-random()*.74);
      const m=leaf(l*.51,0,up+.23),a0=leaf(l*.51,.55,up),a1=leaf(l*.51,-.55,up);
      const shade=high?'#69933f':'#416b37',level=high?1:0;
      tri(root,a0,m,shade,level);tri(root,m,a1,high?'#7a9c43':'#54803c',level);
      tri(a0,tip,m,shade,level);tri(m,tip,a1,high?'#94a84d':'#63863c',level);
    }
  }
  function sycamore(x,z,size){
    post(x,z,0,4.3,.23,'#776049',0,'shade-tree');
    function crown(u,y,v,r,detail){
      const ring=[];
      for(let j=0;j<7;j++){
        const a=turn*j/7,l=r*(.8+random()*.29);
        ring.push([u+Math.cos(a)*l,y+r*random()*.36,v+Math.sin(a)*l]);
      }
      for(let j=0;j<7;j++){
        const a=ring[j],b=ring[(j+1)%7];
        tri(b,a,[u+.3,y+r*.82,v-.23],['#668847','#51733d','#718f4c'][j%3],detail);
        tri(a,b,[u,y-r*.68,v],'#3f633f',detail);
      }
    }
    crown(x,4.84,z,size,0);
    for(let j=0;j<3;j++){
      const a=turn*j/3+random()*.37;
      crown(x+Math.cos(a)*size*.57,4.23+random()*.65,z+Math.sin(a)*size*.57,size*.72,1);
    }
  }
  function dune(x,z,r){
    for(let k=0;k<14;k++){
      const a=k*2.4,b=r*Math.sqrt(random()),u=x+Math.cos(a)*b,v=z+Math.sin(a)*b;
      const h=.37+random()*.52;
      for(let i=0;i<3;i++){
        const t=i*turn/3+a,c=Math.cos(t),s=Math.sin(t);
        tri([u-.19*c,0,v+.19*s],[u+.19*c,0,v-.19*s],[u+s*.35,h,v+c*.35],
          ['#8f9c54','#aca049','#747e47'][i],k<4?1:2);
      }
    }
  }

  // The park walk runs around the touchlines and then between the courts
  // and play lawn. The eastern parking aisle opens to Grand Caribe.
  walk([[-15,1203],[-16,1249],[-16,1296],[-20,1304],[-74,1304],[-74,1257],
    [-74,1208],[-53,1208],[-15,1208]],2.62,.031);
  walk([[-74,1297],[-74,1354],[-42,1355],[-8,1352],[-8,1310],[-19,1304],[-25,1304]],2.6,.039);
  walk([[-35,1304],[-35,1355]],2.32,.042);
  walk([[-4,1266],[-6,1284],[-14,1298],[-16,1299]],2.52,.045);
  entrance(1255,[[-74,1255]],2.24,.046);
  entrance(1364,[[-61,1364],[-32,1370],[-8,1369],[-8,1347]],2.24,.046);
  walk([[-61,1364],[-61,1354]],2.2,.051);
  const paint=(x,z,w,d,color=line)=>box(x,.076,z,w,.012,d,color,1,'court-line');
  function field(x,z){
    box(x,.018,z,52,.036,86,'#658d43',0,'playing-field');
    for(let i=0;i<8;i++)box(x,.043,z-37.5+10*i,46,.014,5,'#71994e',0);
    for(const s of [-1,1]){
      paint(x+23*s,z,.14,80.14);
      paint(x,z+40*s,46,.14);
      for(const [w,d] of [[31,12],[14,4.8]]){
        paint(x,z+(40-d)*s,w,.13);
        for(const side of [-1,1])paint(x+side*w/2,z+s*(40-d*.5),.12,d);
      }
      const end=z+40*s;
      box(x,2.42,end,7.45,.14,.13,line,0,'crossbar');
      for(const side of [-1,1]){
        post(x+side*3.66,end,.05,2.4,.07,line,0);
        post(x+side*3.66,end+1.72*s,.05,2.4,.043,line,1);
        box(x+side*3.66,2.4,end+.86*s,.085,.085,1.72,line,1);
      }
      for(let i=0;i<9;i++)box(x,.24+i*.27,end+s*1.72,7.4,.018,.02,line,2);
      for(let i=-11;i<=11;i++)box(x+i*.32,1.23,end+s*1.72,.018,2.4,.018,line,2);
    }
    paint(x,z,46,.14);
    for(let i=0;i<32;i++){
      const a=turn*i/32;
      box(x+7.7*Math.sin(a),.077,z+7.7*Math.cos(a),1.54,.012,.15,line,1,'pitch-circle',a);
    }
    post(x,z,.08,.015,.19,line,1);
  }
  field(-46,1255);
  for(const z of [1230,1253,1275,1320,1339])bench(-11.2,z);
  for(const x of [-65,-54,-30])bench(x,1307.2,-1);
  function tennis(x,z){
    const clay='#447c79';
    box(x,.028,z,16,.056,35.5,clay,0,'court');
    box(x,.057,z,10.98,.018,23.77,'#447ba0',0,'tennis');
    for(const s of [-1,1]){
      for(const dx of [4.115,5.49])paint(x+s*dx,z,.085,23.85);
      paint(x,z+s*11.885,11.07,.095);
      paint(x,z+s*6.4,8.23,.085);
      post(x+6.2*s,z,0,1.16,.052,steel,0);
    }
    paint(x,z,.08,12.8);
    for(let i=0;i<9;i++)box(x,.15+i*.104,z,12.4,.022,.027,steel,1);
    box(x,1.06,z,12.4,.055,.05,line,0,'tennis-net');
  }
  tennis(-63,1331);tennis(-46.5,1331);
  for(const z of [1313,1349]){
    box(-54.75,.94,z,32.68,1.88,.045,'#386361',0,'windscreen');
    for(let j=0;j<=8;j++)post(-71.08+4.08*j,z,0,3.47,.048,steel,1);
    box(-54.75,3.48,z,32.72,.055,.055,steel,1);
    for(let j=0;j<5;j++)box(-54.75,2.1+j*.26,z,32.63,.022,.02,steel,2);
  }
  for(const x of [-71,-38.5])for(const z of [1314,1331,1348]){
    post(x,z,0,7.3,.077,steel);
    box(x,7.3,z,.89,.18,.49,'#c7ccbd',1);
  }

  // Rubber play surfacing with nested discs, a twin slide and two
  // contrasting triangular sails attached to four corner masts.
  post(-22,1322,.012,.046,9.6,'#dba360',0,'playground');
  post(-22,1335,.012,.066,8.6,'#579b96',0);
  post(-22,1335,.078,.013,6.7,'#357f87',1);
  for(const x of [-29,-15])for(const z of [1316,1329])
    post(x,z,0,(x===-29)===(z===1316)?6.15:4.7,.095,steel,0);
  tri([-29,6,1316],[-29,4.57,1329],[-15,4.57,1316],'#f7db86',0,'shade-sail');
  tri([-15,6,1329],[-15,4.43,1316],[-29,4.43,1329],'#dc7456',0,'shade-sail');
  box(-22,1.72,1323,3.4,.22,3.05,'#b75a3e');
  for(const x of [-23.5,-20.5])for(const z of [1321.7,1324.3])
    post(x,z,.04,2.65,.074,'#275c66',0);
  for(const x of [-22.76,-21.24]){
    const row=(z,y,d)=>[x+d,y,z];
    quad(row(1324.5,1.84,-.57),row(1329,.33,-.57),row(1329,.33,.57),row(1324.5,1.84,.57),'#efb033',0,'slide');
    for(const side of [-.57,.57]){
      quad(row(1324.5,1.84,side),row(1324.5,2.04,side),row(1329,.53,side),row(1329,.33,side),'#e48823',1);
    }
  }
  for(let j=0;j<6;j++)box(-22,.22+j*.28,1320.15+j*.25,1.7,.24,.26,'#387b82',1);
  for(const x of [-26,-18])post(x,1336,0,2.97,.069,'#d88331',0);
  box(-22,2.94,1336,8.2,.12,.14,'#d88331');
  for(const x of [-24,-22,-20]){
    for(const s of [-1,1])post(x+s*.33,1336,.6,2.34,.019,steel,1);
    box(x,.6,1336,.73,.09,.35,'#773e37',1);
  }
  // Keep the stalls vacant and the full aisle free of scenery.
  box(-3.5,.022,1235.25,11.8,.044,62.5,'#727675',0,'parking');
  quad([-4,.06,1203],[-4,.044,1204],[2.4,.044,1204],[2.4,.06,1203],'#727675',0,'entry');
  for(let i=0;i<=20;i++){
    const z=1208+i*2.76;
    box(-6.8,.057,z,5.18,.023,.106,line,1,'stall-line');
    if(i<20)box(-8.99,.143,z+1.38,.18,.21,1.73,'#d1cab3',2);
  }
  for(const z of [1209.38,1212.14]){
    box(-6.8,.05,z,5,.011,2.54,'#417e9b',1);
    box(-6.8,.074,z,3.36,.013,.15,line,2);
  }
  for(const z of [1210,1268,1308,1352]){
    post(-10.8,z,0,6.35,.07,steel);
    box(-10.8,6.35,z,.89,.18,.49,'#ebe5cf',1);
  }
  shelter(-42,1361.6);
  shelter(-21,1362);
  for(const [x,z] of [[-75.8,1215],[-75.8,1249],[-75.8,1288],[-75.8,1319],[-75.8,1345],
    [-32,1211],[-56,1211],[-28,1309],[-12,1217],[-12,1246],[-12,1261],
    [-10,1281],[-13,1300],[-12,1345],[-3,1334],[-6,1375],[-73,1374]])palm(x,z,7.1+random()*4.3);
  for(const [x,z] of [[-68,1374],[-52,1374],[-32,1376],[-15,1375],
    [-2.4,1276],[-3,1299],[-3,1319],[-4,1360],[-61,1308],[-46,1309]])sycamore(x,z,2.94+random()*.8);

  // Beach park. Connect the shaded loop to the bikeway on the west
  // and a short run of sun shelters along the easterly beach.
  entrance(953,[[-131,952],[-125,944],[-112,943],[-105,951],[-101,963],
    [-105,975],[-101,994],[-105,1011],[-115,1018],[-132,1012],[-138,998],
    [-133,980],[-138,969],[-131,952]],2.4,.034);
  entrance(1002,[[-136,1002]],2.48,.043);
  walk([[-133,980],[-122,984],[-112,977],[-104,979],[-90,978]],2.04,.041);
  walk([[-105,951],[-90,951]],1.85,.046);
  walk([[-102,994],[-90,996]],1.85,.047);
  for(const [x,z] of [[-124,957],[-111,968],[-124,992],[-114,1007]])shelter(x,z);
  for(const [x,z] of [[-115,946],[-129,970],[-107,986],[-117,1015]])bench(x,z);
  for(const [x,z] of [[-139,947],[-121,949],[-105,943],[-99,966],
    [-121,976],[-116,976],[-140,989],[-110,999],[-135,1014],[-97,1014]])palm(x,z,6.3+random()*3.4);
  for(const [x,z] of [[-139,959],[-127,966],[-123,1005],[-107,1015]])sycamore(x,z,3.44);
  for(const [x,z] of [[-118,939],[-138,975],[-112,957],[-115,988],[-128,1016],[-105,1005]])dune(x,z,3.1);
  for(let i=0;i<6;i++){
    const x=i%2?-93:-96,z=[944,957,970,985,1002,1011][i];
    post(x,z,0,2.58,.045,'#a37b55',0);
    for(let k=0;k<12;k++){
      const p=j=>[x+1.87*Math.cos(turn*j/12),2.11,z+1.87*Math.sin(turn*j/12)];
      tri(p(k+1),p(k),[x,2.66,z],k%2?'#fff2cb':i%2?'#d96e4b':'#3f939b',0,'parasol');
    }
    for(const d of [-1.12,1.12]){
      box(x,.33,z+d,2.01,.14,.74,'#f4e7ce',1,'lounger');
      for(const s of [-1,1])box(x+.8*s,.14,z+d,.16,.28,.69,stain,2);
    }
  }
  return parts;
}
