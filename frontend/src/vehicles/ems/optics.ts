import {
  BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, ShaderMaterial, SkinnedMesh, Vector3, type Object3D, type Texture,
} from "three";
import { warningGlow } from "./warningGlow.ts";
import { isEmsVan, mountEmergencyLenses } from "../emergency/emergencyLenses.ts";
import type { EmergencyFrame } from "../emergency/emergencySignals.ts";

type Face = number | [first:number,last:number];
type Mask = [role:number, faces:Face[]];
type Part = [name:string, points:number, triangles:number, order:number, mask:number | Mask[]];

// Inclusive triangle runs on the fitted Vito. Keep the upper indicator and
// lower reverse panes independent even where the clear bands overlap in Y.
// Positive X is the driver's left when travelling toward positive Z.
const vitoRoad:Part[] = [
  ["Chrome",28881,15970,0x0a2bc8b7,[
    [1,[[61,148],[150,152],[154,166],[168,254],[256,258],[260,274],[559,606],[957,1003]]],
    [6,[149,153,167,301,[311,326],385,[387,390],[394,397],402,[607,651]]],
    [7,[255,259,275,[456,476],531,[533,536],[542,543],[1004,1044]]],
  ]],
  ["tailights",540,952,0xe2c9d495,[
    // The clear window cuts across the bottom four edge faces. Let
    // the lens atlas clip them without extending reverse into the trim.
    [13,[101,107,369,371]],
    [11,[4,100,[102,106],[110,113],116,[160,163],[166,169],273,370,[372,376],[380,384],[428,435],594,743]],
    [6,[[13,14],[108,109],114,[121,122],126,128,[156,159],[164,165],[588,589]]],
    [7,[[281,282],[377,379],[386,387],[394,395],[422,427],[738,739]]],
    [4,[3,5,[7,12],17,[23,60],[69,82],[92,99],124,127,[129,155],[170,268],274,[276,280],[291,329],
        [337,349],358,[360,368],393,[396,421],[436,541],551,[556,582],[584,585],597,[603,683],
        [698,732],[734,735],737,[754,823]]],
  ]],
];
const shvanRoad:Part[] = [
  ["low",36,32,0x85b9a088,1], ["stop",136,152,0x83de38da,4],
  ["turnL",48,58,0x80272516,6], ["turnR",48,58,0x87296609,7],
  ["reverse",92,100,0xe47010a7,11],
];
const vitoRoof:Part[] = [
  ["glass_girofar0",1491,2512,0xe39e26ce,8], ["Glass_girofar2",520,844,0xb842a5b9,8],
];
const shvanRoof:Part[] = [
  // The last sixteen ten-face lenses in the interior hardware primitive
  // face forward, sideways and aft. Do not light the steel frames.
  ["bottom",1366,1126,0x5b700134,[[8,[[966,1125]]]]],
  ["beaconL",50,54,0x6fb8834c,8], ["beaconR",50,54,0x07e6f5e7,8],
];

// Reject a different mesh, changed triangle order, missing side or moved
// chamber before creating the per-vehicle draw. Never edit the source mesh.
function fit(root:Object3D, parts:Part[], vito:boolean, roof:boolean) {
  const meshes=new Map<string,Mesh>();
  let invalid=false;
  root.updateWorldMatrix(true,true);
  root.traverseVisible(m=>{
    if (!(m instanceof Mesh) || !(m.material instanceof MeshStandardMaterial) || !m.material.visible) return;
    const name=m.material.name;
    if (!parts.some(([slot])=>name===slot)) return;
    if (vito && m.name!=="Body_"+name) return;
    if (name==="bottom" && m.name!=="Ambulance_Stuff_Inner") return;
    if (meshes.has(name) || m instanceof InstancedMesh || m instanceof SkinnedMesh) invalid=true;
    meshes.set(name,m);
  });
  if (invalid || meshes.size!==parts.length) return;
  const xyz:number[]=[], roles:number[]=[], indices:number[]=[], uv:number[]=[];
  const atlasUV:number[]=[];
  const inv=root.matrixWorld.clone().invert(), frame=new Matrix4(), p=new Vector3();
  const banks=new Uint8Array(14);
  let headlights=0, brakes=0;
  for (const [name,points,triangles,order,mask] of parts) {
    const mesh=meshes.get(name)!;
    const g:BufferGeometry=mesh.geometry, pos=g.attributes.position, idx=g.index;
    if (pos?.count!==points || pos.itemSize!==3 || idx?.count!==triangles*3 ||
        g.drawRange.start || g.drawRange.count<idx.count) return;
    let signature=0;
    for (let i=0;i<idx.count;++i) signature=(Math.imul(signature,31)+idx.getX(i))>>>0;
    if (signature!==order) return;
    frame.multiplyMatrices(inv,mesh.matrixWorld);
    // The donors are already in chassis metres. The parent may have a
    // dynamic stance or a garage transform, but no lamp is a moving part.
    if (frame.elements.some((v,i)=>!Number.isFinite(v) || Math.abs(v-Number(i%5===0))>1e-5)) return;
    if (name==="tailights" && g.attributes.uv?.count!==points) return;
    const remap=new Map<number,number>();
    const spans:Mask[]=typeof mask==="number" ? [[mask,[[0,triangles-1]]]] : mask;
    let sides=0;
    for (const [role,faces] of spans) for (const span of faces) {
      const from=typeof span==="number"?span:span[0], to=typeof span==="number"?span:span[1];
      if (role===1) headlights+=to-from+1;
      if (role===4) brakes+=to-from+1;
      for (let i=3*from;i<3*(to+1);i++) {
        const j=idx.getX(i), key=role*points+j;
        const existing=remap.get(key);
        if (existing!==undefined) {indices.push(existing);continue;}
        p.fromBufferAttribute(pos,j);
        if (!Number.isFinite(p.lengthSq())) return;
        const x=Math.abs(p.x), left=p.x>0, front=p.z>0;
        const code=role===4 && vito && p.y>1.7 ? 5 : role;
        if (roof) {
          if (vito) {
            const rear=name==="glass_girofar0";
            if (p.y<2.32 || p.y>2.47 || x<.09 || x>.59 ||
                (rear ? Math.abs(p.z+2.1285)>.041 : Math.abs(p.z-.07)>.094)) return;
          } else if (name==="bottom") {
            if (x<.34 || x>.782 || p.y<1.953 || p.y>2.196 || p.z< -2.016 || p.z>1.525) return;
          } else if ((name==="beaconL")!==left || x<.175 || x>.652 ||
                     p.y<2.136 || p.y>2.262 || p.z<.935 || p.z>1.126) return;
        } else {
          if (code===5) {
            if (x>.201 || p.y<1.781 || p.y>1.819 || p.z> -2.459 || p.z< -2.499) return;
          } else if (x<.51 || x>.895 || p.y<.686 || p.y>1.511 ||
                     Math.abs(p.z)<2.268 || Math.abs(p.z)>2.598) return;
          const turn=role===6 || role===7;
          if (turn ? left!==(role===6) : front!==(role===1)) return;
          banks[code]|=(turn?front:left)?1:2;
        }
        sides|=left?1:2;
        remap.set(key,roles.length);
        indices.push(roles.length);
        xyz.push(p.x,p.y,p.z);
        roles.push(code);
        if (!roof) {
          uv.push(x-(vito ? .65 : .663),p.y-(vito ? .769 : .961));
          if (vito) atlasUV.push(g.attributes.uv.getX(j),g.attributes.uv.getY(j));
        }
      }
    }
    if (vito && sides!==3) return;
  }
  if (!roof && [1,4,6,7,11].some(r=>banks[r]!==3)) return;
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new BufferAttribute(new Float32Array(xyz),3));
  geometry.setIndex(indices);
  if (!roof) {
    geometry.setAttribute("lensRole",new BufferAttribute(new Uint8Array(roles),1));
    geometry.setAttribute("lensLocal",new BufferAttribute(new Float32Array(uv),2));
    geometry.userData.reverseLamps=true;
    if (vito) geometry.setAttribute("uv",new BufferAttribute(new Float32Array(atlasUV),2));
    const tail=meshes.get("tailights")?.material as MeshStandardMaterial | undefined;
    measured.set(geometry,{vito,atlas:tail?.map});
  }
  return {geometry,headlights,brakes};
}
const measured=new WeakMap<BufferGeometry,{vito:boolean;atlas?:Texture|null}>();
export function measureEmsLamps(id:string,root:Object3D) {
  if (!isEmsVan(id)) return;
  const vito=id==="review-vito-ambulance";
  return fit(root,vito?vitoRoad:shvanRoad,vito,false);
}
const optical={
  side:DoubleSide, forceSinglePass:true, transparent:true, depthWrite:false, toneMapped:false,
  polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-3,
};

export function emsLensMaterial(geometry:BufferGeometry) {
  const source=measured.get(geometry);
  if (!source) return;
  const {vito,atlas}=source;
  return new ShaderMaterial({
    ...optical, name:"Ambulance road lamps", uniforms:{reversePower:{value:0},lensAtlas:{value:atlas??null}},
    defines:atlas?{VITO_PANES:1}:{},
    vertexShader:`
      attribute vec4 lampState;
      attribute float lensRole;
      attribute vec2 lensLocal;
      varying vec4 state;
      varying vec3 pane;
      #ifdef VITO_PANES
        varying vec4 rear;
      #endif
      void main() {
        state=lampState;
        pane=vec3(lensLocal,lensRole);
        #ifdef VITO_PANES
          rear=vec4(uv,position.x,position.z);
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float reversePower;
      #ifdef VITO_PANES
        uniform sampler2D lensAtlas;
      #endif
      varying vec4 state;
      varying vec3 pane;
      #ifdef VITO_PANES
        varying vec4 rear;
      #endif
      void main() {
        float night=step(.5,state.x), high=step(1.5,state.x);
        float role=floor(pane.z+.5);
        vec2 xy=pane.xy;
        vec4 lit=vec4(0.);
        #ifdef VITO_PANES
          // Reduced triangles cross the red/clear boundary. Read the actual
          // red pigment and split the clear strip at its measured divider.
          if(rear.w<0. && role!=5.) {
            float glass=texture2D(lensAtlas,rear.xy).g;
            role=glass<.23 ? 4. : xy.y<.28 ? 11. : rear.z>0. ? 6. : 7.;
          }
        #endif
        if (role==1.) {
          // Vito has a single reflector per side. The Shvan has separate
          // outer low and inner driving beams in the same donor material.
          ${vito ? `
          vec2 cell=xy-vec2(.008,-.010);
          float boost=high;
          ` : `
          vec2 cell=vec2(abs(xy.x)-.080,xy.y);
          if (xy.x<0. && high==0.) discard;
          float boost=1.-step(0.,xy.x);
          `}
          float radius=length(cell*vec2(1.,1.21));
          float core=1.-smoothstep(.006,.055,radius);
          float ring=1.-smoothstep(.001,.009,abs(radius-.046));
          float power=.52+.44*core+.1*ring+boost*(.31-.27*core);
          lit=vec4(mix(vec3(.74,.86,1.),vec3(1.),core),night*power);
        } else if (role==4. || role==5.) {
          float tail=role==4. ? night*.49 : 0.;
          vec2 cells=xy/.015;
          float led=1.-smoothstep(.08,.42,length(fract(cells)-.5));
          led=mix(led,.23,smoothstep(.28,.74,length(fwidth(cells))));
          vec3 red=mix(vec3(.72,.002,.001),vec3(1.,.114,.03),led);
          lit=vec4(red+state.y*vec3(.19,.012,.002),max(tail,state.y*.98));
        } else if (role==6. || role==7. || role==11.) {
          float activePower=role==11.?reversePower:step(1.5,role==6.?state.z:state.w);
          vec2 cells=xy/.019;
          float led=1.-smoothstep(.07,.39,length(fract(cells)-.5));
          led=mix(led,.2,smoothstep(.28,.74,length(fwidth(cells))));
          vec3 color=role==11.?mix(vec3(.78,.88,1.),vec3(1.),led)
                              :mix(vec3(1.,.19,.001),vec3(1.,.49,.034),led);
          lit=vec4(color,.98*activePower);
        }
        if (lit.a<.01) discard;
        vec2 rib=xy*vec2(535.,814.);
        vec2 detail=1.-smoothstep(vec2(.5),vec2(2.8),fwidth(rib));
        lit.rgb*=.96+dot(detail*cos(rib),vec2(.062,.045));
        gl_FragColor=lit;
        #include <colorspace_fragment>
      }`,
  });
}

function roofFit(root:Object3D,id:string) {
  const vito=id==="review-vito-ambulance";
  return fit(root,vito?vitoRoof:shvanRoof,vito,true);
}
export function hasEmsBeacons(root:Object3D,id:string) {
  if (!isEmsVan(id)) return false;
  const roof=roofFit(root,id);
  roof?.geometry.dispose();
  return !!roof;
}

// The roof banks share one draw but never receive the turn or brake state.
// Use only the network frame delivered by the existing emergency controller.
export function mountVehicleBeacons(root:Object3D,id:string) {
  if (!isEmsVan(id)) return mountEmergencyLenses(root,id);
  const roof=roofFit(root,id);
  if (!roof) return;
  const material=new ShaderMaterial({
    ...optical, name:"Ambulance roof",
    uniforms:{negative:{value:0},positive:{value:0}},
    vertexShader:`
      varying vec3 point;
      void main(){
        point=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float negative;
      uniform float positive;
      varying vec3 point;
      void main(){
        float power=point.x<0.?negative:positive;
        if (power<.01) discard;
        // Local lamp pitch stays constant on the Shvan side panels. Fade
        // subpixel diodes to their integrated light to prevent shimmer.
        float x=abs(point.x);
        vec2 p=vec2(x,point.y);
        ${id==="review-vito-ambulance" ? `
        if(point.z< -1.) p-=vec2(.377,2.364);
        else p-=vec2(.339,2.409);
        ` : `
        if(x>.7) p=vec2(point.z,point.y-2.138);
        else if(point.z>1.3) p-=vec2(x>.5?.583:.418,1.995);
        else if(point.z< -1.8) p-=vec2(.528,point.y>2.11?2.158:2.062);
        else p-=vec2(.415,2.199);
        `}
        vec2 grid=p/vec2(.032,.025);
        float detail=1.-smoothstep(.27,.82,length(fwidth(grid)));
        float radius=length(fract(grid+.5)-.5);
        float diode=mix(.21,1.-smoothstep(.055,.38,radius),detail);
        float reflector=mix(.48,1.-smoothstep(.12,.63,radius),detail);
        float band=1.-smoothstep(.022,.065,abs(p.y));
        vec3 color=${id==="review-vito-ambulance"?"vec3(.002,.105,1.)":"vec3(1.,.006,.002)"};
        vec3 lens=color*(.59+.34*reflector+.17*band);
        vec3 hot=mix(lens,vec3(1.),diode*(.44+.35*band));
        gl_FragColor=vec4(hot*power,.93+.07*reflector);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new Mesh(roof.geometry,material);
  const glow=warningGlow(id==="review-vito-ambulance",material);
  mesh.add(glow);
  mesh.name="EMS roof emitters";
  mesh.frustumCulled=true;
  mesh.renderOrder=4;
  mesh.visible=false;
  root.add(mesh);
  let disposed=false;
  return {
    update({negative,positive}:EmergencyFrame) {
      const u=material.uniforms;
      if (disposed || (u.negative.value===negative && u.positive.value===positive)) return false;
      u.negative.value=negative;
      u.positive.value=positive;
      mesh.visible=negative>0 || positive>0;
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed=true;
      mesh.removeFromParent();
      glow.geometry.dispose();
      glow.material.dispose();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
