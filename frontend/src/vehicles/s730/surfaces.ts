import { DoubleSide, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "../../game/preview/windowTones.ts";
import { finishReflection } from "../tools/fleetReflections.ts";

// The cab carries a per-vertex part index and a base color, not a photographic
// atlas. Keep the stitching, gauge faces and steering trim in its existing draw.
// Dials are static. The four rolling meshes use the actual tire sheet.
const prelude = `
varying vec3 vPartPos;
float lineAt(float x,float width){
 float a=max(fwidth(x)*.65,.00008);
 return 1.-smoothstep(width-a,width+a,abs(x));
}
float inset(vec2 p,vec2 size,float bevel){
 vec2 d=abs(p)-size+bevel;
 float sd=length(max(d,vec2(0.)))+min(0.,max(d.x,d.y))-bevel;
 float a=max(.00009,fwidth(sd)*.65);
 return 1.-smoothstep(-a,a,sd);
}
float cabGrain(vec2 uv){
 vec3 t=fract(vec3(floor(uv).xyx)*vec3(.1031,.1030,.0973));
 t+=dot(t,t.yzx+33.33);
 return (fract((t.x+t.y)*t.z)-.5)*(1.-smoothstep(.7,2.2,length(fwidth(uv))));
}
`;
const tires=`
float radius=length(vPartPos.yz);
float d=(radius-AV_BEAD)/(AV_TREAD-AV_BEAD);
float rib=lineAt(d-.235,.008)+lineAt(d-.26,.003)+lineAt(d-.57,.004);
float cut=lineAt(d-.226,.006)+lineAt(d-.60,.005);
float a=atan(vPartPos.y,vPartPos.z);
float masks=lineAt(d-.405,.084);
float relief=.5+.5*cos(a*490.);
float fine=relief*(1.-smoothstep(.7,2.9,fwidth(a)*490.))*masks;
float rubber=clamp(diffuseColor.r*.94+.0025,.004,.041)*(1.+.45*rib-.42*cut+.22*fine);
diffuseColor.rgb=rubber*vec3(.96,.99,1.045);
roughnessFactor=clamp(.86-rib*.22-fine*.1-(rubber-.018)*3.,.54,.89);
`;
const rims=`
float r=length(vPartPos.yz),depth=abs(vPartPos.x);
float lip=smoothstep(AV_BEAD-.029,AV_BEAD-.012,r);
float lugs=smoothstep(.177,.18,depth)*(1.-smoothstep(.181,.188,r));
float line1=lineAt(r-AV_BEAD+.012,.0015);
float line2=lineAt(r-AV_BEAD+.021,.0009);
float ring=clamp(lineAt(r-.144,.002)+line1+line2,0.,1.);
float brushed=cos(r*1760.)*(1.-smoothstep(.7,2.9,fwidth(r)*1760.));
diffuseColor.rgb=mix(vec3(.423,.475,.515),vec3(.68,.72,.755),max(lugs,lip));
diffuseColor.rgb*=1.+brushed*.055-ring*.52;
roughnessFactor=clamp(.285-.117*lip-.083*lugs+ring*.12+.052*brushed,.145,.42);
metalnessFactor=.86;
`;
const hubs=`
float r=length(vPartPos.yz);
float ring=max(lineAt(r-.062,.004),lineAt(r-.128,.0025));
float cap=1.-smoothstep(.051,.054,r);
float silver=clamp(ring+cap*.59,0.,1.);
diffuseColor.rgb=mix(vec3(.041,.049,.061),vec3(.46,.51,.55),silver);
roughnessFactor=.4-.195*silver;
metalnessFactor=.68+.18*silver;
`;
const instruments=`
varying float vCabPart;
vec3 gauge(vec2 q,float angle){
 float r=length(q);
 float a=atan(q.y,q.x);
 float ticks=step(-.70,sin(a))*lineAt(cos(a*12.),.12)*lineAt(r-.78,.085);
 vec2 needle=vec2(cos(angle),sin(angle));
 float needleMask=inset(vec2(dot(q,needle)-.264,dot(q,vec2(-needle.y,needle.x))),vec2(.41,.023),.02);
 return vec3(.025,.041,.054)+lineAt(r-.96,.04)*vec3(.44,.52,.58)+
       ticks*vec3(.61,.88,1.)+needleMask*vec3(1.,.117,.034)+lineAt(r,.082)*vec3(.36);
}
`;
const cabin=`
vec3 p=vPartPos;
float id=vCabPart;
float g=cabGrain((p.xy+p.zy*vec2(.72,.09))*252.);
if(id>6.5 && id<10.5){
 // Original bucket cushions, backrests, side pads and head restraints.
 float side=p.x>0.?p.x-.484:p.x+.567;
 bool cushion=id<7.5;
 vec2 fabric=vec2(side,cushion?p.z:p.y);
 float d=abs(side);
 float panel=1.-smoothstep(.174,.178,d);
 float perforation=lineAt(length(fract(fabric*135.)-.5),.167)*(1.-smoothstep(.2,1.2,length(fwidth(fabric*135.))));
 float seam=lineAt(d-.185,.0017)+lineAt(d-.196,.0016);
 float stitch=clamp(seam,0.,1.)*step(-.15,cos(fabric.y*480.));
 float roll=.5+.5*cos(fabric.y*78.);
 diffuseColor.rgb*=1.+g*.2+panel*(.09-.38*perforation-.155*pow(roll,5.));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.52,.338,.17),stitch*.89);
 roughnessFactor=.61+.09*panel+.12*g;
}else if(id>5.5 && id<6.5){
 // Steering rim. Project onto the original tilted wheel plane.
 vec2 q=vec2(p.x-.428,dot(p.yz-vec2(2.467,2.063),vec2(.614,.789)));
 float a=atan(q.y,q.x);
 float seam=lineAt(length(q)-.192,.00185)*step(-.32,sin(a*161.));
 float marker=lineAt(q.x,.006)*smoothstep(.156,.184,q.y);
 diffuseColor.rgb=vec3(.025,.023,.022)*(1.+.21*g)+vec3(.36,.18,.083)*clamp(seam+marker,0.,1.);
 roughnessFactor=.54+.10*g;
}else if(id>4.5 && id<5.5){
 vec2 q=vec2(p.x-.429,dot(p.yz-vec2(2.44,2.043),vec2(.614,.789)));
 float face=smoothstep(2.33,2.392,p.y);
 float edge=inset(q,vec2(.104,.055),.021)-inset(q,vec2(.099,.051),.018);
 float key=inset(vec2(abs(q.x)-.132,q.y),vec2(.019,.038),.007);
 float slat=lineAt(q.y-.013,.002)+lineAt(q.y+.013,.002);
 float accent=face*clamp(edge+key*slat,0.,1.);
 diffuseColor.rgb=mix(vec3(.029,.031,.033)*(1.-.6*key+.17*g),vec3(.54,.585,.59),accent);
 roughnessFactor=.58-.34*accent;
 metalnessFactor=.04+.77*accent;
}else if(id>10.5){
 // Cockpit fascia. All graphics live on original dashboard triangles.
 float front=1.-smoothstep(2.30,2.32,p.z);
 vec2 dash=p.xy-vec2(.451,2.248);
 float border=inset(dash,vec2(.205,.088),.039)*front;
 float inside=inset(dash,vec2(.200,.083),.034)*front;
 float trim=lineAt(p.y-2.134,.008)*front;
 float vents=inset(vec2(abs(p.x)-.904,p.y-2.231),vec2(.094,.065),.013)*front;
 float slat=lineAt(sin((p.y-2.231)*157.),.24);
 float steel=clamp(trim+border-inside+vents*slat*.62,0.,1.);
 diffuseColor.rgb=mix(diffuseColor.rgb*(1.+.15*g),vec3(.26,.275,.285),steel);
 roughnessFactor=.69-.42*steel; metalnessFactor=.03+.73*steel;
 diffuseColor.rgb*=1.-.9*vents*(1.-slat);
 vec2 dial=vec2(abs(dash.x)-.118,dash.y);
 vec3 face=gauge(dial/.068,dash.x>0.?3.77:2.77);
 float screen=inset(dash,vec2(.04,.047),.006);
 float bar=lineAt(dash.y-.021,.003)+lineAt(dash.y+.012,.002)+lineAt(dash.y+.024,.002);
 vec3 readout=screen*vec3(.028,.21,.33)*(.39+bar*(1.-step(.026,abs(dash.x))));
 vec3 display=face*lineAt(length(dial),.069)+readout;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.008,.012,.017)+.4*display,inside);
 totalEmissiveRadiance+=display*.49*inside;
}else if(id>3.5 && id<4.5){
 vec2 uv=p.xy-vec2(-.383,2.226);
 float panel=inset(uv,vec2(.157,.08),.012);
 float glass=inset(uv,vec2(.15,.073),.008);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.27,.28),panel);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.008,.024,.039),glass);
 roughnessFactor=.61-.4*panel;
}else if(id>1.5&&id<2.5){
 float roof=smoothstep(2.85,3.11,p.y);
 diffuseColor.rgb=mix(vec3(.029,.036,.042),vec3(.166,.157,.14),roof)*(1.+.24*g);
 roughnessFactor=.8;
}
`;

function detail(copy:MeshStandardMaterial,key:string) {
  const cab=key==="cab", rear=key.endsWith("B");
  const part=cab ? cabin : key.startsWith("tire") ? tires : key.startsWith("rim") ? rims : hubs;
  const code=part.replaceAll("AV_BEAD",rear?"0.303":"0.316").replaceAll("AV_TREAD",rear?"0.521":"0.527");
  const cacheKey=copy.customProgramCacheKey();
  copy.customProgramCacheKey=()=>cacheKey+"|s730-"+key;
  copy.onBeforeCompile=shader=>{
    const cabVertex=cab?"attribute vec4 _avpart; varying float vCabPart;":"";
    shader.vertexShader="varying vec3 vPartPos; "+cabVertex+"\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nvPartPos=position;"+(cab?"vCabPart=_avpart.x;":""));
    shader.fragmentShader=prelude+(cab?instruments:"")+"\n"+shader.fragmentShader.replace("#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n{\n"+code+"\n}");
  };
}

function role(node:Mesh, m:MeshStandardMaterial) {
  const a=node.geometry.attributes;
  const wheel=/^Wheel_([FB])[LR]_(tire|rim|black)$/.exec(node.name);
  if (wheel && m.name===wheel[2]) {
    if (m.name==="tire" && (!m.map || !a.uv || a.uv.count!==a.position?.count)) return;
    return m.name+(m.name==="black"?"":wheel[1]);
  }
  if (node.name!=="Body_"+m.name) return;
  if (m.name==="interior" && a._avpart?.itemSize===4 && !a._avpart.normalized &&
      a._avpart.count===a.position?.count && m.vertexColors && a.color?.count===a.position?.count) return "cab";
  if (m.name==="mirror" || /^(window|clear|orange|red)glass$/.test(m.name)) return m.name;
}

function finish(original:MeshStandardMaterial,key:string) {
  const copy=original.clone();
  if (key==="mirror") finishReflection(copy,"mirror");
  else if (key.endsWith("glass")) {
    copy.transparent=true;
    copy.depthWrite=false;
    copy.forceSinglePass=true;
    copy.side=DoubleSide;
    if (key==="windowglass") {
      const tone=WINDOW_TONES[DEFAULT_WINDOW_TONE];
      copy.userData.cabinWindow=true;
      copy.color.set(tone.color);
      copy.opacity=tone.opacity;
      copy.roughness=tone.roughness;
      copy.metalness=0;
    }
  } else detail(copy,key);
  return copy;
}

// The garage owns one root. Driving and parking may already have moved
// the wheel meshes to steering pivots. Never edit the cached GLTF materials.
export function prepareS730Surfaces(...roots:Object3D[]) {
  const originals=new Map<Mesh,MeshStandardMaterial>();
  const copies=new Map<MeshStandardMaterial,Map<string,MeshStandardMaterial>>();
  for (const root of roots) root.traverse(node=>{
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial) || originals.has(node)) return;
    const original=node.material, key=role(node,original);
    if (!key) return;
    let variants=copies.get(original);
    if (!variants) copies.set(original,variants=new Map());
    let copy=variants.get(key);
    if (!copy) variants.set(key,copy=finish(original,key));
    originals.set(node,original);
    node.material=copy;
  });
  return ()=>{
    for (const [node,material] of originals) node.material=material;
    for (const variants of copies.values()) for (const copy of variants.values()) copy.dispose();
    originals.clear();
    copies.clear();
  };
}
