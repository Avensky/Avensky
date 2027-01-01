import {
  BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, ShaderMaterial, SkinnedMesh, Vector3, type Object3D,
} from "three";

// Projector axes measured through the clear front covers, 10 mm outside.
export const s730BeamMounts = [[-1.0305,.920,2.8214],[1.0295,.920,2.8218]];

// One indexed surface per emitter type. The high circuit includes the inner
// bulbs, upper grille and roof lamps. Keep the reflector bowls dimmer.
// The last six values bound absolute X, height and longitudinal position.
type Slot = [name:string, code:number, points:number, triangles:number,
  minX:number,maxX:number,minY:number,maxY:number,minZ:number,maxZ:number];
const slots:Slot[] = [
  ["low",      1, 172, 166, 1.019,1.041,.909,.931,2.695,2.740],
  ["high",    12, 653, 550, .689,.857,.891,3.364,2.715,2.875],
  ["lowBowl", 15, 297, 533, .932,1.086,.842,.992,2.676,2.770],
  ["highBowl",16, 268, 476, .765,.932,.847,.955,2.764,2.804],
  ["fog",      3, 163, 134, .820,.845,.651,.676,2.810,2.846],
  ["marker",  14, 161, 134, .833,.844,3.117,3.128,2.813,2.828],
  ["side",    17, 464, 344, 1.217,1.231,.862,.881,-1.239,-.023],
  ["tail",    13,3920,2724, .827,1.101,.673,.760,-2.878,-2.873],
  ["stop",     4,3392,2352, .798,.926,.699,.765,-2.880,-2.875],
  ["reverse", 11,1600,1120, .857,.922,.699,.725,-2.880,-2.875],
  ["turnL",    6,2011,1448, .940,1.254,.704,.954,-2.881,2.692],
  ["turnR",    7,1974,1408, .940,1.254,.704,.954,-2.881,2.692],
];
const count=slots.reduce((n,s)=>n+s[2],0);
const triangles=slots.reduce((n,s)=>n+s[3],0);
const measured=new WeakSet<BufferGeometry>();
// The rear LEDs are smaller than a screen pixel at following distance.
// Only the outer, rear-facing portions of the clear and red lenses diffuse
// their light. Exclude the folded edges and the shared front glass.
const covers = [["Body_redglass",18,59],["Body_clearglass",19,28]] as const;
const coverVertices=3* covers.reduce((n,row)=>n+row[2],0);

// Copy only the light faces into one emission draw. There are no new lights
// on the transparent windows, silver trim, trailer or painted deflectors.
export function measureS730Lamps(root:Object3D) {
  const meshes=new Map<string, Mesh>();
  let invalid=false;
  root.updateWorldMatrix(true,true);
  root.traverseVisible(node=>{
    if (!(node instanceof Mesh) || !slots.some(s=>node.name==="Body_"+s[0])) return;
    if (meshes.has(node.name) || !(node.material instanceof MeshStandardMaterial) ||
        !node.material.visible || node.material.transparent || "Body_"+node.material.name!==node.name ||
        node instanceof InstancedMesh || node instanceof SkinnedMesh) invalid=true;
    meshes.set(node.name,node);
  });
  if (invalid || meshes.size!==slots.length) return;
  const local=root.matrixWorld.clone().invert(), frame=new Matrix4(), p=new Vector3();
  const xyz=new Float32Array(3*(count+coverVertices)), coords=new Float32Array(2*(count+coverVertices));
  const roles=new Uint8Array(count+coverVertices), indices=new Uint16Array(3*triangles+coverVertices);
  let base=0, next=0, headlights=0, brakes=0;
  for (const [name,code,points,faces,x0,x1,y0,y1,z0,z1] of slots) {
    const mesh=meshes.get("Body_"+name)!;
    const g:BufferGeometry=mesh.geometry, position=g.attributes.position, idx=g.index;
    if (position?.itemSize!==3 || position.count!==points || idx?.count!==faces*3 ||
        g.drawRange.start!==0 || g.drawRange.count<idx.count) return;
    frame.multiplyMatrices(local,mesh.matrixWorld);
    const signal=code===6 || code===7;
    let banks=0;
    for (let i=0;i<points;i++) {
      p.fromBufferAttribute(position,i).applyMatrix4(frame);
      const x=Math.abs(p.x);
      if (!Number.isFinite(p.lengthSq()) || x<x0 || x>x1 || p.y<y0 || p.y>y1 || p.z<z0 || p.z>z1) return;
      if (signal && ((p.x>0)!==(code===6) || (p.z>0 ? p.z<2.087 : p.z> -2.875))) return;
      p.toArray(xyz,3*(base+i));
      roles[base+i]=code;
      coords[2*(base+i)]=(2*x-x0-x1)/(x1-x0);
      coords[2*(base+i)+1]=(2*p.y-y0-y1)/(y1-y0);
    }
    // Demand both sides for every circuit, all three high-beam banks and
    // both ends for each turn direction, even after an indexed mesh edit.
    for (let i=0;i<idx.count;i++) {
      const j=idx.getX(i);
      if (j>=points) return;
      const a=3*(base+j), y=xyz[a+1];
      const side=signal ? xyz[a+2]>0 : xyz[a]>0;
      const level=code===12 ? (y>3 ? 2 : y>1.9 ? 1 : 0) : 0;
      banks|=1<<(2*level+Number(side));
      indices[next++]=base+j;
    }
    if (banks!==(code===12 ? 63 : 3)) return;
    if (code===1) headlights=faces;
    if (code===4) brakes=faces;
    base+=points;
  }
  const corners=[new Vector3(),new Vector3(),new Vector3()];
  for (const [name,code,faces] of covers) {
    const pane=root.getObjectByName(name);
    if (!(pane instanceof Mesh) || !pane.visible || !(pane.material instanceof MeshStandardMaterial) ||
        !pane.material.visible || "Body_"+pane.material.name!==name) return;
    const g:BufferGeometry=pane.geometry, idx=g.index, pos=g.attributes.position;
    if (!idx || idx.count%3 || !pos || g.drawRange.start || g.drawRange.count<idx.count) return;
    frame.multiplyMatrices(local,pane.matrixWorld);
    const start=next;
    let sides=0;
    for (let i=0;i<idx.count;i+=3) {
      for (let j=0;j<3;j++) corners[j].fromBufferAttribute(pos,idx.getX(i+j)).applyMatrix4(frame);
      const [a,b,c]=corners;
      if (Math.max(a.z,b.z,c.z)>-2.929 || (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)>=-2e-10) continue;
      for (const v of corners) {
        if (!(Math.abs(v.x)>.76 && Math.abs(v.x)<1.13 && v.y>.65 && v.y<.78 && v.z> -2.932)) return;
        sides |= v.x>0 ? 1 : 2;
        v.toArray(xyz,3*base);
        roles[base]=code;
        indices[next++]=base++;
      }
    }
    if (sides!==3 || next-start!==faces*3) return;
  }
  const geometry=new BufferGeometry();
  geometry.setIndex(new BufferAttribute(indices,1));
  geometry.setAttribute("position",new BufferAttribute(xyz,3));
  geometry.setAttribute("lensRole",new BufferAttribute(roles,1));
  geometry.setAttribute("lensLocal",new BufferAttribute(coords,2));
  geometry.userData.reverseLamps=true;
  measured.add(geometry);
  return {geometry,headlights,brakes};
}

// Use the same per-entity controls in the inspection bay and on the road.
// The lamp-state vector contains beam level, service brake and two flashes.
export function s730LensMaterial(geometry:BufferGeometry) {
  if (!measured.has(geometry)) return;
  return new ShaderMaterial({
    name:"S730 road lamps", uniforms:{reversePower:{value:0}}, transparent:true,
    side:DoubleSide, forceSinglePass:true, depthWrite:false, toneMapped:false,
    polygonOffset:true, polygonOffsetUnits:-3, polygonOffsetFactor:-1,
    vertexShader:`
      attribute vec4 lampState;
      attribute float lensRole;
      attribute vec2 lensLocal;
      uniform float reversePower;
      varying vec4 emission;
      varying vec3 cover;
      void main() {
        float code=lensRole;
        float night=step(.5,lampState.x), high=step(1.5,lampState.x);
        vec3 white=vec3(.81,.912,1.), amber=vec3(1.,.24,.004);
        vec3 red=vec3(1.,.009,.004);
        emission=vec4(0.);
        if(code==1.) emission=vec4(white*1.8,night);
        if(code==12.) emission=vec4(white*2.4,high);
        if(code==15. || code==16.) {
          float center=1.-smoothstep(.10,1.2,length(lensLocal));
          emission=vec4(white,(.45+.45*center)*(code==15. ? night : high));
        }
        if(code==3.) emission=vec4(1.,.79,.52,night-high);
        if(code==14.) emission=vec4(1.,.89,.72,night);
        if(code==17.) emission=vec4(amber,.85*night);
        if(code==13.) emission=vec4(.68,.007,.003,.82*night);
        if(code==4.) emission=vec4(red*1.8,lampState.y);
        if(code==11.) emission=vec4(1.,.945,.83,reversePower);
        if(code==6. || code==7.) emission=vec4(amber*1.5,step(1.5,code==6. ? lampState.z : lampState.w));
        cover=vec3(abs(position.x),position.y,code);
        if(code>=18.) emission=vec4(night,lampState.y,
          step(1.5,position.x>0. ? lampState.z : lampState.w),reversePower);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec4 emission;
      varying vec3 cover;
      float strip(vec2 center,vec2 size){
        vec2 off=abs(cover.xy-center)-size+.006;
        float d=length(max(off,vec2(0.)))+min(0.,max(off.x,off.y))-.006;
        return 1.-smoothstep(-.004,.006,d);
      }
      void main() {
        vec4 lit=emission;
        if(cover.z>18.5) {
          float back=strip(vec2(.89,.713),vec2(.044,.019));
          lit=vec4(1.,.91,.76,emission.w*back*.88);
        } else if(cover.z>17.5) {
          float tail=max(strip(vec2(.954,.680),vec2(.142,.009)),
                         strip(vec2(1.093,.717),vec2(.009,.045)));
          float stop=max(strip(vec2(.862,.755),vec2(.071,.013)),
                         strip(vec2(.809,.725),vec2(.015,.032)));
          float blink=strip(vec2(1.005,.717),vec2(.069,.02));
          float signal=blink*emission.z;
          lit=vec4(mix(vec3(1.,.005,.002),vec3(1.,.29,.006),signal),
             max(max(tail*emission.x*.57,stop*emission.y*.89),signal*.91));
        }
        if(lit.a<.01) discard;
        gl_FragColor=lit;
        #include <colorspace_fragment>
      }`,
  });
}
