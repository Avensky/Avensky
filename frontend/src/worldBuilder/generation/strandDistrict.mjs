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
export function installSector(R,world,tile,lamps){
 const [x,z]=tile.origin,{positions,indices}=geometryData(tile);
 const handles=[world.createCollider(R.ColliderDesc.trimesh(positions,indices).setTranslation(x,0,z))];
 for(const [a,y,b] of lamps)if(a>=x&&a<x+125&&b>=z&&b<z+125)
  handles.push(world.createCollider(R.ColliderDesc.cuboid(.09,2.85,.09).setTranslation(a,y+2.85,b)));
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
    else if(type===2)colors.push(.075,.092,.10);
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
 for(const offset of [-3.28,-.105,.105,3.28]){
  const a=[];
  for(let i=0;i<r.length;i++){
   const [x,y,z]=r[i],p=r[Math.max(0,i-1)],q=r[Math.min(r.length-1,i+1)];
   const dx=q[0]-p[0],dz=q[2]-p[2],l=Math.hypot(dx,dz);
   for(const d of [offset-.058,offset+.058])a.push(x+d*dz/l,y+.022,z-d*dx/l);
  }
  const g=new T.BufferGeometry(),idx=[];
  for(let i=0;i<r.length-1;i++){const k=2*i;idx.push(k,k+1,k+2,k+1,k+3,k+2)}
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
