import {
  BufferGeometry, Float32BufferAttribute, LatheGeometry, Mesh, MeshStandardMaterial, Vector2,
  type Object3D,
} from "three";
import { machineAlloy } from "../tools/fleetFinish.ts";
import { sharedFleetRoughness } from "../tools/fleetMaterialLibrary.ts";

// Keep the Sierra highway tread in UV1. Its sidewall and staggered tread rows
// occupy separate annuli on the sheet. Wrap the outer rows over the shoulder
// instead of stretching them across a square edge.
function casing() {
  // Axial distance, rolling radius, distance from the centre of the atlas tile.
  const shoulder = [
    [.150,.258,109], [.163,.315,128], [.163,.395,151], [.159,.439,169],
    [.150,.464,185], [.131,.478,197], [.105,.485,210],
  ];
  const section = [[-.150,0,0], ...shoulder.map(([x,r,s]) => [-x,r,s]),
    [0,.48629,248], ...shoulder.reverse()];
  const g = new LatheGeometry(section.map(([x,r])=>new Vector2(r,x)), 48).rotateZ(-Math.PI/2);
  // A cap meeting at radius zero has only one triangle per sector.
  const stride = 6 * (section.length-1);
  g.setIndex([...g.index!.array].filter((_, i)=>i % stride >= 3));
  const p = g.attributes.position, uv = [];
  for (let i=0;i<p.count;i++) {
    const [,r,s] = section[i%section.length], f = r ? s/r : 0;
    uv.push((768 + f*p.getZ(i))/1024, (256 - f*p.getY(i))/1024);
  }
  g.setAttribute("uv1", new Float32BufferAttribute(uv, 2));
  return g;
}

// Keep the original eight studs, hub and rolled lip. The low-resolution
// painted vents between them become recessed openings in the same draw.
// Rear discs seat deeper to meet the short rear hubs.
function dish(front:boolean) {
  const profile = front ? [.119,.130,.128,.113,.111,.126,.143,.159]
                        : [.030,.043,.046,.059,.072,.095,.128,.159];
  const radii = [.121,.144,.155,.209,.22,.237,.25,.27];
  const positions:number[] = [], colors:number[] = [], indices:number[] = [];
  function add(x:number, radius:number, angle:number, value:number) {
    colors.push(value, value, value);
    return positions.push(x, radius*Math.cos(angle), radius*Math.sin(angle))/3-1;
  }
  function quad(a:number,b:number,c:number,d:number) { indices.push(a,b,c,a,c,d); }
  const step = Math.PI/20;
  const tint = [.34,.84,1,.92,.59,.34,.76,.39];
  const rings = radii.map((r,i)=>Array.from({length:40},(_,j)=>{
    const corner = j%5===1 || j%5===4;
    const inset = corner ? (i===2 ? .009 : i===3 ? -.009 : 0) : 0;
    return add(profile[i],r+inset,(j-2.5)*step,tint[i]);
  }));
  for(let i=0;i<rings.length-1;i++) for(let j=0;j<40;j++) {
    if(i===2 && j%5>=1 && j%5<=3) continue;
    const k=(j+1)%40;
    quad(rings[i][j], rings[i+1][j], rings[i+1][k], rings[i][k]);
  }
  for(let j=0;j<40;j+=5) {
    const edge=[rings[2][j+1], ...rings[3].slice(j+1,j+5), ...rings[2].slice(j+2,j+5).reverse()];
    const y=.182*Math.cos(j*step), z=.182*Math.sin(j*step);
    let last=edge;
    // A shallow rolled bevel, dark vent walls and the drum behind each port.
    for(const [scale,depth,tone] of [[.86,.004,.77],[.86,.04,.024]]) {
      const next=edge.map(v=>{
        const a=y+(positions[v*3+1]-y)*scale, b=z+(positions[v*3+2]-z)*scale;
        return add(positions[v*3]-depth,Math.hypot(a,b),Math.atan2(b,a),tone);
      });
      for(let i=0;i<8;i++) quad(last[i],last[(i+1)%8],next[(i+1)%8],next[i]);
      last=next;
    }
    const center=add(profile[2]-.042,.182,j*step,.009);
    for(let i=0;i<8;i++) indices.push(last[i],last[(i+1)%8],center);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(positions,3));
  g.setAttribute("color",new Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Build the profiles once. Each truck owns a separate set of GPU buffers,
// shared by its four hubs and released when that copy leaves the scene.
let templates: [BufferGeometry, BufferGeometry, BufferGeometry] | undefined;

export function prepareTacticalWheels(...roots:Object3D[]) {
  const corners = ["FL","FR","BL","BR"].map(tag=>{
    const name="Wheel_"+tag+"_Shell";
    const hubs = new Set(roots.map(root=>root.getObjectByName(name)).filter(Boolean));
    if(hubs.size!==1) return;
    const shell=[...hubs][0]!;
    const front=tag[0]==="F";
    const match=(slot:string,vertices:number,indices:number)=>{
      const pieces=shell.children.filter(m=>m instanceof Mesh && m.material.name===slot);
      if(pieces.length!==1) return;
      const piece=pieces[0];
      if(piece instanceof Mesh && piece.material instanceof MeshStandardMaterial &&
          piece.geometry.attributes.position?.count===vertices && piece.geometry.index?.count===indices) return piece;
    };
    const rim=match("alloy",front?163:127,648), tire=match("rubber",283,1080);
    if(!rim || !tire || !match("Hub hardware",1806,3672) || !rim.material.map ||
      tire.material.map?.channel!==1 || !tire.geometry.attributes.uv1) return;
    return {rim,tire,front,left:tag[1]==="L"};
  });
  if(!corners.every(c=>c!==undefined)) return;
  if(!corners.every(({rim,tire})=>rim.material===corners[0].rim.material &&
      tire.material===corners[0].tire.material)) return;

  const steel:MeshStandardMaterial=corners[0].rim.material.clone();
  steel.map=null;
  steel.color.set("#a2a9af");
  steel.vertexColors=true;
  // The dark recess behind each opening should receive no brushed highlights.
  machineAlloy(steel, { expression: "smoothstep(.01,.14,diffuseColor.r)", scale: 1 });
  const rubber:MeshStandardMaterial=corners[0].tire.material.clone();
  rubber.roughnessMap=sharedFleetRoughness("rubber-micrograin");
  rubber.bumpMap=rubber.map;
  rubber.bumpScale=.018;
  templates ??= [casing(), dish(true), dish(false)];
  const [band,upFront,rear] = templates.map(g=>new BufferGeometry().copy(g));
  const undo:(()=>void)[]=[];
  function install(mesh:Mesh,g:BufferGeometry,m:MeshStandardMaterial,flip:boolean) {
    const {material,geometry}=mesh, orientation=mesh.quaternion.clone();
    if(flip)mesh.rotateY(Math.PI);
    mesh.material=m;
    mesh.geometry=g;
    undo.push(()=>{
      mesh.material=material;
      mesh.geometry=geometry;
      mesh.quaternion.copy(orientation);
    });
  }
  for(const {rim,tire,front,left} of corners) {
    install(rim,front?upFront:rear,steel,!left);
    install(tire,band,rubber,!left);
  }
  return ()=>{
    if(!undo.length)return;
    for(const restore of undo.splice(0))restore();
    for(const item of [steel,rubber,band,upFront,rear])item.dispose();
  };
}
