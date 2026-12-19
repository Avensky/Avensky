// Private district input is supplied by the caller. Importing this module
// never edits installed map content or registers a second destination.
export function depthTint(y){
 const depth=Math.max(0,-y);
 return [0.009+.10*Math.exp(-depth*2.8),.025+.52*Math.exp(-depth*1.34),.065+.53*Math.exp(-depth*.95)];
}
export function geometryData(tile){
 const positions=Float32Array.from(tile.positions.flat());
 const indices=Uint32Array.from(tile.faces.flat());
 if(tile.classes.length!==tile.faces.length||indices.length%3||positions.length%3||
    !positions.every(Number.isFinite)||indices.some(i=>i>=positions.length/3))throw Error('Invalid Strand tile');
 return {positions,indices};
}
export function contactHeight(data,x,z){
 const tile=data.tiles.find(({origin:[a,b]})=>x>=a&&z>=b&&x<a+125&&z<b+125);
 if(!tile)throw Error('Outside district');
 x-=tile.origin[0];z-=tile.origin[1];
 for(const f of tile.faces){
  const [a,b,c]=f.map(i=>tile.positions[i]);
  const u=b[0]-a[0],v=b[2]-a[2],w=c[0]-a[0],r=c[2]-a[2],d=u*r-v*w;
  const s=((x-a[0])*r-(z-a[2])*w)/d,t=(u*(z-a[2])-v*(x-a[0]))/d;
  if(s>=-1e-7&&t>=-1e-7&&s+t<=1.0000001)return a[1]+s*(b[1]-a[1])+t*(c[1]-a[1]);
 }
 throw Error('Uncovered district point');
}
export function installSector(R,world,tile,lamps,solids=[]){
 const [x,z]=tile.origin,{positions,indices}=geometryData(tile);
 const handles=[world.createCollider(R.ColliderDesc.trimesh(positions,indices).setTranslation(x,0,z))];
 for(const [a,y,b] of lamps)if(a>=x&&a<x+125&&b>=z&&b<z+125)
  handles.push(world.createCollider(R.ColliderDesc.cuboid(.09,2.85,.09).setTranslation(a,y+2.85,b)));
 for(const [a,y,b,w,h,d,angle] of solids)if(a>=x&&a<x+125&&b>=z&&b<z+125)
  handles.push(world.createCollider(R.ColliderDesc.cuboid(w/2,h/2,d/2).setTranslation(a,y,b).setRotation({x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)})));
 return ()=>handles.forEach(h=>world.removeCollider(h,true));
}
export function buildVisual(T,data,tiles=data.tiles){
 const group=new T.Group();
 const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const water=new T.MeshBasicMaterial({color:0x66dcd7,transparent:true,opacity:.10,depthWrite:false,side:T.DoubleSide});
 for(const tile of tiles){
  const {positions,indices}=geometryData(tile);
  const colors=[],xyz=[],sea=[];
  for(let i=0;i<tile.faces.length;i++){
   const type=tile.classes[i];
   for(let j=0;j<3;j++){
    const v=3*indices[i*3+j],x=positions[v],y=positions[v+1],z=positions[v+2];
    xyz.push(x,y,z);
    if(type===1){colors.push(...depthTint(y));sea.push(x,0,z)}
    else if(type===2||type===4)colors.push(.075,.092,.10);
    else if(type===3)colors.push(.085,.22,.18);
    else{
     const k=Math.min(1,Math.max(0,(y-.06)*2.2));
     colors.push(.78-.57*k,.65-.31*k,.39-.22*k);
    }
   }
  }
  function mesh(points,material,rgb){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(points,3));
   if(rgb)g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
   const m=new T.Mesh(g,material);m.position.set(tile.origin[0],0,tile.origin[1]);group.add(m);
  }
  mesh(xyz,mat,colors);if(sea.length)mesh(sea,water);
 }
 return group;
}
export function addRoadDetails(T,data,group){
 const r=data.road;
 addLandscape(T,data,group);
 if(data.link)addBypass(T,data.link,group);
 for(const offset of [-7.1,-3.75,-.4,.4,3.75,7.1,12.6]){
  const a=[];
  for(let i=0;i<r.length;i++){
   const [x,y,z]=r[i],p=r[Math.max(0,i-1)],q=r[Math.min(r.length-1,i+1)];
   const dx=q[0]-p[0],dz=q[2]-p[2],l=Math.hypot(dx,dz);
   for(const d of [offset-.058,offset+.058])a.push(x+d*dz/l,y+.022,z-d*dx/l);
  }
  const g=new T.BufferGeometry(),idx=[];
  for(let i=0;i<r.length-1;i++){if((Math.abs(offset)===3.75||offset===12.6)&&i%3)continue;const k=2*i;idx.push(k,k+1,k+2,k+1,k+3,k+2)}
  g.setAttribute('position',new T.Float32BufferAttribute(a,3));g.setIndex(idx);
  group.add(new T.Mesh(g,new T.MeshBasicMaterial({color:Math.abs(offset)<1?0xffc14a:0xf1efdc,side:T.DoubleSide})));
 }
 const pole=new T.BoxGeometry(.18,5.7,.18),head=new T.BoxGeometry(.55,.19,.55);
 const metal=new T.MeshBasicMaterial({color:0x394b50}),lens=new T.MeshBasicMaterial({color:0xffdf98});
 for(const [x,z] of data.lamps){
  const y=contactHeight(data,x,z);
  for(const [g,m,h] of [[pole,metal,2.85],[head,lens,5.70]]){
   const item=new T.Mesh(g,m);item.position.set(x,y+h,z);group.add(item);
  }
 }
}
// Bake soft lamp pools into a single surface shader. No shadow maps or
// per-tile point lights. Coordinates remain in the district frame.
export function applyDusk(T,group,lamps){
 const materials=new Set();
 group.traverse(o=>{if(o.material?.vertexColors)materials.add(o.material)});
 for(const material of materials){
  material.onBeforeCompile=shader=>{
   shader.uniforms.strandLights={value:lamps.map(([x,z])=>new T.Vector2(x,z))};
   shader.vertexShader='varying vec3 strandPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nstrandPoint=(modelMatrix*vec4(position,1.)).xyz;');
   shader.fragmentShader='varying vec3 strandPoint;\nuniform vec2 strandLights['+lamps.length+'];\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
    'outgoingLight*=vec3(.16,.21,.32); for(int i=0;i<'+lamps.length+';i++){vec2 d=strandPoint.xz-strandLights[i]; outgoingLight+=vec3(.54,.31,.095)*exp(-dot(d,d)/55.)*smoothstep(0.,.1,strandPoint.y);}\n#include <opaque_fragment>');
  };
  material.needsUpdate=true;
 }
}

// Build instances and simple contact proxies from the same transforms.
export function landscapeParts(data){
 const batches={box:[],stone:[],leaf:[]},solids=[];
 function part(shape,color,x,y,z,w,h,d,a,solid=false){
  const transform=[x,y,z,w,h,d,a];
  batches[shape].push([color,...transform]);
  if(solid)solids.push(transform);
 }
 for(const [kind,x,z,s,a] of data.nature){
  const y=contactHeight(data,x,z);
  if(kind==='rock')part('stone',a<3?0x766d62:0x918977,x,y+.18*s,z,1.8*s,1.12*s,1.6*s,a,true);
  else if(kind==='reed'){
   for(let j=-2;j<=2;j++)part('leaf',j%2?0xb5ac50:0x899842,x+.22*j,y+.48*s,z+.2*Math.sin(j),.32,s*(1.2-.15*Math.abs(j)),.32,a);
  }else if(kind==='bush'){
   part('stone',a<3?0x648338:0x426940,x,y+.31*s,z,2*s,1.42*s,1.65*s,a);
   for(const side of [-1,1])part('stone',side>0?0x899943:0x64844b,x+side*s*Math.cos(a),y+.19*s,z-side*s*Math.sin(a),1.35*s,.95*s,1.1*s,a);
  }
  else{
   const palm=kind==='palm',h=s*(palm?6:3);
   part('box',0x72563b,x,y+h/2-.1,z,.32,h+.2,.32,a,true);
   if(!palm)part('stone',a<3?0x36694b:0x528143,x,y+h,z,3.8*s,4*s,3.6*s,a);
   else for(let j=0;j<7;j++){
    const b=a+j*2*Math.PI/7;
    part('leaf',j%2?0x628632:0x42773e,x+s*Math.cos(b),y+h+.22*Math.sin(j),z-s*Math.sin(b),3*s,.52*s,1*s,b);
   }
  }
 }
 for(const [kind,x,z,a,side] of data.sites){
  const pos=(u,v)=>[x+side*(u*Math.cos(a)+v*Math.sin(a)),z+side*(v*Math.cos(a)-u*Math.sin(a))];
  const ground=(u,v)=>contactHeight(data,...pos(u,v));
  function box(color,u,v,y,w,h,d,solid=false){
   const [px,pz]=pos(u,v);
   part('box',color,px,y,pz,w,h,d,a,solid);
  }
  if(kind==='park'){
   // Drape the lot and stripes on the compiled height field.
   for(let i=-11;i<0;i++)for(let j=-10;j<10;j++){
    const u=i+.5,v=j+.5;
    box(0x696e6a,u,v,ground(u,v)-.072,1.01,.22,1.01);
   }
   for(let v=-9;v<=9;v+=3)for(let i=-5;i<0;i++)box(0xeee5ce,i+.5,v,ground(i+.5,v)+.072,1,.025,.11);
   for(const v of [-7,0,7]){
    const base=ground(6,v);
    for(const u of [2,9]){
     const [px,pz]=pos(u,v+2),bottom=ground(u,v+2);
     box(0x775e40,u,v+2,bottom+1.6,.3,3.4,.3,true);
     part('stone',0x467643,px,bottom+3.8,pz,4.6,3.3,4.6,a);
    }
    box(0x996f43,6,v,base+.75,1,.12,2.5,true);
    for(const u of [5,7])box(0xbc8a54,u,v,base+.44,.45,.14,2.5);
    for(const t of [-1,1])box(0x544a36,6,v+t,base+.34,.32,.76,.26);
    box(0x42633b,10,v,ground(10,v)+.48,2,1.1,4);
   }
   continue;
  }
  const villa=kind==='villa',count=villa?2:4;
  for(let i=0;i<count;i++){
   const v=(i-(count-1)/2)*(villa?11:5.3),d=villa?9:5.3,y=ground(2,v),h=villa?6:8.4;
   box(i%2?0xe6ceaf:0xfff3df,2,v,y+h/2-.6,10,h+1.2,d,true);
   box(villa?0x42515a:0x99583d,2,v,y+h+.15,11,.32,d+.35);
   box(0x745841,-3.05,v,y+1.15,.18,2.3,d*.66);
   for(let level=3;level<h-1;level+=2.7){
    for(const u of [-3.08,7.08])box(0x315567,u,v,y+level+1,.2,1.9,d*.81);
    box(0xf4e8cc,-3.8,v,y+level,1.7,.22,d,true);
    box(0x67949b,-4.55,v,y+level+.49,.12,.84,d);
   }
  }
 }
 return {batches,solids};
}
function addLandscape(T,data,group){
 const {batches}=landscapeParts(data);
 const shapes={box:new T.BoxGeometry(),stone:new T.IcosahedronGeometry(.5),leaf:new T.OctahedronGeometry(.5)};
 const obj=new T.Object3D();
 for(const [key,rows] of Object.entries(batches)){
  const mesh=new T.InstancedMesh(shapes[key],new T.MeshLambertMaterial({flatShading:true}),rows.length);
  rows.forEach(([color,x,y,z,w,h,d,a],i)=>{
   obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.y=a;obj.updateMatrix();
   mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,new T.Color(color));
  });
  group.add(mesh);
 }
}

// Open cuts are removed from terrain. Use one set of sections for both
// visible faces and physical contacts, including the covered portion.
export function bypassFaces(link){
 const {height:h,edges:e,covered:[first,last]}=link;
 const faces={road:[],wall:[],roof:[],yellow:[],white:[],light:[],tile:[]};
 const point=(i,u,v)=>{
  const [[x,z],[a,b]]=e[i];
  const [cx,,,,grade]=link.landing,px=x+(a-x)*u;
  const crossfall=grade*(px-cx)*Math.max(0,1-(h.length-1-i)/8);
  return [px,h[i]+v+crossfall,z+(b-z)*u];
 };
 const quad=(name,a,b,c,d)=>faces[name].push(...a,...b,...c,...c,...b,...d);
 for(let i=0;i<e.length-1;i++){
  const j=i+1,closed=i>=first&&i<last;
  const ribbon=(name,u,v,r,t)=>quad(name,point(i,u,v),point(i,r,t),point(j,u,v),point(j,r,t));
  ribbon('road',0,0,1,0);
  ribbon('yellow',.49,.012,.51,.012);
  if(closed)ribbon('roof',0,5.2,1,5.2);
  for(const side of [0,1]){
   const sign=side? -1:1,inside=side+.003*sign;
   const height=k=>closed?5.2:Math.max(.7,(i<first?1.5:Math.max(1.6,h.at(-1)+.65-(h.length-1-k)*.085))-h[k]);
   quad('wall',point(i,side,0),point(i,side,height(i)),point(j,side,0),point(j,side,height(j)));
   ribbon('white',side+.07*sign,.012,side+.084*sign,.012);
   ribbon('tile',inside,.32,inside,.55);
   if(closed&&i%5===0)ribbon('light',side+.11*sign,5.18,side+.16*sign,5.18);
  }
 }
 for(const k of [first,last])quad('wall',point(k,0,5.2),point(k,1,5.2),point(k,0,8),point(k,1,8));
 // Paint only. Never spawn obstacles or enable racing in live traffic.
 if(link.sprint){
  const [start,finish,braking]=link.sprint;
  const at=(s,u,y)=>{
   const i=link.station.findIndex(d=>d>=s);
   const f=(s-link.station[i-1])/(link.station[i]-link.station[i-1]);
   const p=point(i-1,u,y),q=point(i,u,y);
   return p.map((x,k)=>x+(q[k]-x)*f);
  };
  const bar=(color,s,len,a,b)=>quad(color,at(s,a,.025),at(s,b,.025),at(s+len,a,.025),at(s+len,b,.025));
  bar('white',start,.36,.07,.93);
  for(let j=0;j<4;j++)for(let k=j%2;k<20;k+=2)
   bar('white',finish+j*.4,.4,.05+k*.045,.095+k*.045);
  for(const side of [.01,.99]){
   for(const [s,color] of [[start,'tile'],[finish,'light'],[braking,'yellow']]){
    quad(color,at(s,side,.4),at(s,side,5),at(s+1,side,.4),at(s+1,side,5));
   }
  }
 }
 return faces;
}
export function installBypass(R,world,link){
 const {road,wall,roof}=bypassFaces(link);
 const handles=[road,wall,roof].map(arr=>{
  const p=Float32Array.from(arr),idx=Uint32Array.from({length:p.length/3},(_,i)=>i);
  return world.createCollider(R.ColliderDesc.trimesh(p,idx));
 });
 return ()=>handles.forEach(h=>world.removeCollider(h,true));
}
function addBypass(T,link,group){
 const colors={road:0x37424d,wall:0x688291,roof:0x193147,yellow:0xfbc452,white:0xbdd2d9,light:0xfff7dc,tile:0x17bebc};
 for(const [kind,xyz] of Object.entries(bypassFaces(link))){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  group.add(new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide,color:colors[kind]})));
 }
}
