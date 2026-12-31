import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix3, Matrix4,
  Mesh, MeshStandardMaterial, Quaternion, Vector3
} from "three";
import {deinterleaveGeometry} from "three/addons/utils/BufferGeometryUtils.js";

// X left, Y up, Z forward, distances in metres. Axle attitude is solved from
// both wheel heights. The cab and spring eyes remain in body coordinates.
const halfTrack=.786, height=.34845;
const vec=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const clamp=(v,b)=>Number.isFinite(v) ? Math.max(-b,Math.min(b,v)) : 0;
const rollAxis=vec(0,0,1), steeringAxis=vec(0,1,0);

// An inboard fitting pass narrowed the donor's axle tubes and rack. Join them
// to their moving hubs with eight sleeves. Two extra stays carry the
// rear upper shock eyes on the raised crossmember. All use one draw.
// Cylinder rings sit inside the existing castings, so no exposed end caps.
function hardware(linkage) {
  const rods=10, sides=8, geo=new BufferGeometry(), ix=[];
  const attribute=()=>new BufferAttribute(new Float32Array(rods*sides*2*3),3).setUsage(DynamicDrawUsage);
  const positions=attribute(), normals=attribute();
  const circle=Array.from({length:sides},(_,j)=>[Math.cos(2*Math.PI*j/sides),Math.sin(2*Math.PI*j/sides)]);
  for(let i=0;i<rods;i++)for(let j=0;j<sides;j++){
    const a=i*sides*2+j,b=i*sides*2+(j+1)%sides;
    ix.push(a,b,a+sides,b,b+sides,a+sides);
  }
  geo.setIndex(ix); geo.setAttribute("position",positions); geo.setAttribute("normal",normals);
  const material=new MeshStandardMaterial({name:"Lightbody joint sleeves",color:0x424749,metalness:.63,roughness:.55});
  const part=new Mesh(geo,material);
  part.name="LB85_Hub_Sleeves";
  part.castShadow=linkage.castShadow; part.receiveShadow=linkage.receiveShadow;
  linkage.add(part);
  const u=vec(),v=vec(),n=vec();
  function tube(index,a,b,radius) {
    n.subVectors(b,a).normalize();
    u.crossVectors(n,steeringAxis).normalize(); v.crossVectors(n,u);
    for(let j=0;j<sides;j++){
      const [c,s]=circle[j], i=2*index*sides+j;
      const x=u.x*c+v.x*s,y=u.y*c+v.y*s,z=u.z*c+v.z*s;
      positions.setXYZ(i,a.x+x*radius,a.y+y*radius,a.z+z*radius);
      positions.setXYZ(i+sides,b.x+x*radius,b.y+y*radius,b.z+z*radius);
      normals.setXYZ(i,x,y,z); normals.setXYZ(i+sides,x,y,z);
    }
  }
  for(let j=0;j<2;j++){
    const sign=j===0?1:-1;
    tube(8+j,vec(sign*.173,.553,-1.184),vec(sign*.173,.625,-1.244),.011);
  }
  return {tube,part,flush(){
    positions.needsUpdate=normals.needsUpdate=true;
    geo.computeBoundingBox(); geo.computeBoundingSphere();
  },dispose(){part.removeFromParent();geo.dispose();material.dispose()}};
}

// Prepared once against the original triangle seams. Faces are in the order
// of the donor's export. No name matching against other trucks is permitted.
function makeParts(source,target) {
  const index=source.index.array;
  const p=target.attributes.position, n=target.attributes.normal;
  const pos=p.clone(), norm=n.clone();
  p.setUsage(DynamicDrawUsage); n.setUsage(DynamicDrawUsage);
  const owned=new Set(), normal=new Matrix3(), tmp=vec(),base=vec(),localNormal=vec();
  function bind(ranges,leaf=null) {
    const ids=new Set();
    for(const [first,last] of ranges)for(let i=3*first;i<3*last;i++) ids.add(index[i]);
    for(const i of ids){
      if(owned.has(i)) throw Error("Shared Lightbody suspension vertex");
      owned.add(i);
    }
    const vertices=Uint16Array.from(ids);
    // A cubic flex profile on each side of the rigid spring saddle. The
    // derivative is zero at each eye and at the saddle to avoid kinks.
    const weight=leaf&&new Float32Array(vertices.length), slope=leaf&&new Float32Array(vertices.length);
    if(leaf) for(let j=0;j<vertices.length;j++){
      const z=pos.getZ(vertices[j]),[a,b,c,d]=leaf;
      const t=Math.min(1,Math.max(0,z<b ? (z-a)/(b-a) : (d-z)/(d-c)));
      weight[j]=t*t*(3-2*t);
      slope[j]=6*t*(1-t)*(z<b ? 1/(b-a) : -1/(d-c));
    }
    return matrix=>{
      normal.getNormalMatrix(matrix);
      for(let j=0;j<vertices.length;j++) {
        const i=vertices[j];
        tmp.fromBufferAttribute(pos,i).applyMatrix4(matrix);
        localNormal.fromBufferAttribute(norm,i);
        if(leaf) {
          // Inverse transpose of the local blend Jacobian for a Z-axis
          // axle roll with an additional spring-envelope derivative.
          const w=weight[j], e=matrix.elements;
          base.fromBufferAttribute(pos,i);
          const a=1+w*(e[0]-1),b=w*e[1],det=a*a+b*b;
          const nx=(a*localNormal.x-b*localNormal.y)/det,ny=(b*localNormal.x+a*localNormal.y)/det;
          localNormal.set(nx,ny,localNormal.z-slope[j]*(nx*(tmp.x-base.x)+ny*(tmp.y-base.y))).normalize();
          tmp.lerp(base,1-w);
        } else localNormal.applyNormalMatrix(normal);
        p.setXYZ(i,tmp.x,tmp.y,tmp.z); n.setXYZ(i,localNormal.x,localNormal.y,localNormal.z);
      }
    };
  }
  return {bind,flush(){
    p.needsUpdate=n.needsUpdate=true;
  },reset(){p.array.set(pos.array);n.array.set(norm.array);p.needsUpdate=n.needsUpdate=true}};
}

// Move between two measured pins. Scale only along the line between pins,
// retaining the barrel diameter as the shock or slip joint telescopes.
function slider(apply, anchor, endpoint) {
  const axis=endpoint.clone().sub(anchor), length=axis.length();axis.normalize();
  const [x,y,z]=axis.toArray(),q=new Quaternion(),dir=vec(),m=new Matrix4(),s=new Matrix4();
  return axle=>{
    dir.copy(endpoint).applyMatrix4(axle).sub(anchor);
    const k=dir.length()/length-1;
    q.setFromUnitVectors(axis,dir.normalize());
    s.set(1+k*x*x,k*x*y,k*x*z,0, k*y*x,1+k*y*y,k*y*z,0,
          k*z*x,k*z*y,1+k*z*z,0, 0,0,0,1);
    m.makeRotationFromQuaternion(q).multiply(s);
    dir.copy(anchor).applyMatrix4(m).negate().add(anchor);
    apply(m.setPosition(dir));
  };
}

// The donor frame had flat crossmembers over the differential and below
// the prop shaft. Form clearance arches on this driving copy only. No
// external panels, outlets, cabin or original shared geometry are changed.
function notchFrame(node) {
  const pieces=[];
  function adjust(name,count,edit) {
    const part=node(name), source=part.geometry;
    if(source.index.count!==count*3) throw Error("Unexpected Lightbody chassis topology");
    const geo=source.clone();
    deinterleaveGeometry(geo);
    const p=geo.attributes.position, ids=new Set();
    function shape(ranges,delta) {
      ids.clear();
      for(const [a,b] of ranges)for(let i=3*a;i<3*b;i++)ids.add(geo.index.getX(i));
      for(const i of ids) {
        const x=Math.abs(p.getX(i)), y=p.getY(i), z=p.getZ(i);
        p.setY(i,y+delta(x,y,z));
      }
    }
    edit(shape);
    // Re-shade only altered triangles and their shared vertices. Preserve
    // the donor's authored split normals everywhere else.
    ids.clear();
    const indices=geo.index.array, rest=source.attributes.position;
    for (let i=0;i<indices.length;i+=3) {
      const a=indices[i], b=indices[i+1], c=indices[i+2];
      if(p.getY(a)!==rest.getY(a)||p.getY(b)!==rest.getY(b)||p.getY(c)!==rest.getY(c))
        ids.add(a).add(b).add(c);
    }
    geo.computeVertexNormals();
    const normal=source.attributes.normal;
    for(let i=0;i<p.count;i++)if(!ids.has(i))geo.attributes.normal.setXYZ(i,normal.getX(i),normal.getY(i),normal.getZ(i));
    geo.computeBoundingBox();geo.computeBoundingSphere();
    part.geometry=geo;
    pieces.push({part,source,geo});
  }
  adjust("LB85_Cab_Trim",7077,shape=>{
    shape([[2283,2289],[3661,3667]],(x,y)=>(x<.2?.633:.591)+.32*(y-.535)-y);
    shape([[2345,2374],[3723,3752]],x=>x<.08?-.092:0);
    shape([[3760,4026]],(x,y,z)=>.238-.24*(y-.396));
    shape([[4026,4170]],(x,y,z)=>z>.99?Math.max(0,.64-y)*.52:0);
    shape([[1004,2283],[2289,2345],[2374,3661],[3667,3723],[3752,3760],[4236,6411]],(x,y,z)=>{
      if(x<.15&&y<.535&&z>.11&&z<.14)return .018;
      if(z<1.30||z>1.87||y>.601||x>.439)return 0;
      if(x<.12)return z<1.38?.035:.108;
      return z<1.38?0:.094;
    });
  });
  adjust("LB85_Exhaust_Trim",502,shape=>{
    shape([[100,268]],(x,y,z)=>z<-.10&&z>-.26?(z<-.19?.035:.064):0);
  });
  return ()=>{for(const {part,source,geo} of pieces){part.geometry=source;geo.dispose()}};
}

// Face ranges require the linked axle, frame and exhaust exports in their
// authored order. An incompatible LOD keeps the ordinary workshop pivots.
function matches(geo, vertices, faces, boundaries) {
  return geo?.index?.count===3*faces && geo.attributes.position?.count===vertices &&
    geo.attributes.normal?.count===vertices &&
    boundaries.every(([face,start])=>geo.index.getX(3*face)===start);
}

export function bindLightbodySuspension(root,rolling) {
  const node=name=>root.getObjectByName(name);
  const link=node("LB85_Linkage"), source=link?.geometry;
  if(rolling.length!==4 || node("LB85_Hub_Sleeves") ||
    !matches(source,7816,6562,[[0,3025],[872,7402],[1340,7635],[1760,289],[2228,179],
      [2648,4749],[3520,6231],[3988,6498],[4408,1477],[4878,1321],[5298,4441],
      [5988,3956],[6186,4147],[6348,2919],[6546,3251]]) ||
    !matches(node("LB85_Cab_Trim")?.geometry,7466,7077,[[1004,3733],[2283,3672],[2345,3638],
      [3661,3672],[3723,3638],[3760,4085],[4026,2973],[4236,3349]]) ||
    !matches(node("LB85_Exhaust_Trim")?.geometry,401,502,[[100,353],[267,50]]))return;
  // Positive X is the authored Left. Snapshot order and side labels differ.
  // Use chassis coordinates and leave the spinning tire and disc untouched.
  const wheels=[],byPivot=new Map();
  for(const {definition,pivot} of rolling){
    const [x,y,z]=definition.center, sign=x>0?1:-1, front=z>0;
    const i=(front?0:2)+(sign<0?1:0);
    const tag=(front?"Front_":"Rear_")+(sign>0?"Left":"Right");
    if(wheels[i] || byPivot.has(pivot) || !pivot.isObject3D ||
       pivot.getObjectByName("Tire_Empty_"+tag)?.parent!==pivot ||
       definition.steers!==front || ![x,y,z].every(Number.isFinite) ||
       Math.abs(x-sign*halfTrack)>1e-5 || Math.abs(y-height)>1e-5 ||
       Math.abs(z-(front?1.583289:-1.31446))>1e-5)return;
    const wheel={hub:pivot,rest:vec(x,y,z),sign,travel:0,angle:0};
    byPivot.set(pivot,wheel);
    wheels[i]=wheel;
  }
  const mutable=source.clone();
  deinterleaveGeometry(mutable);
  const parts=makeParts(source,mutable);
  const {bind}=parts;
  // Differential, axle housings, U bolts, plates, lower shock eyes and
  // driveshaft yokes are rigidly attached to each moving axle.
  const rearHousing=bind([[0,872],[1340,1608],[1700,1744],[2228,2496],[2588,2632],[5988,6186]]);
  const frontHousing=bind([[2648,3520],[3988,4300],[4878,5190],[6348,6546]]);
  const rearLeaves=bind([[872,1104],[1760,1992]],[-1.852,-1.395,-1.24,-.725]);
  const frontLeaves=bind([[3520,3752],[4408,4642]],[1.082,1.505,1.652,2.079]);
  const rearShaft=slider(bind([[6186,6202]]),vec(.02690725,.48224163,.279569),vec(-.00777525,.38487136,-.91448));
  const frontShaft=slider(bind([[6546,6562]]),vec(-.15841661,.40890098,.6897386),vec(-.11628687,.33826998,1.180472));
  const rack=bind([[5298,5454]]),rackMatrix=new Matrix4(),shift=new Matrix4();
  const rearShock=[1,-1].map((s,i)=>slider(bind([i?[2524,2588]:[1636,1700]]),
    vec(s*.173,.551,-1.182),vec(s*.372,.213,-1.206)));
  const frontShock=[1,-1].map((s,i)=>slider(bind([i?[5218,5282]:[4328,4392]]),
    vec(s*.404,.589,1.669),vec(s*.404,.193,1.675)));
  const restoreFrame=notchFrame(node);
  link.geometry=mutable;
  mutable.computeBoundingBox();mutable.boundingBox.expandByScalar(.27);
  mutable.computeBoundingSphere();mutable.boundingSphere.radius+=.27;
  const couplers=hardware(link),front=new Matrix4(),rear=new Matrix4();
  const axisQ=new Quaternion(),steerQ=new Quaternion(),a=vec(),b=vec(),c=vec(),d=vec();
  function axle(matrix,left,right,frontAxle,steerLeft,steerRight,changed) {
    const roll=Math.asin((left-right)/(2*halfTrack));
    matrix.makeRotationZ(roll);
    matrix.setPosition(height*Math.sin(roll),height*(1-Math.cos(roll))+(left+right)/2,0);
    axisQ.setFromAxisAngle(rollAxis,roll);
    const steer=(steerLeft+steerRight)*.5;
    if(frontAxle&&changed){
      rackMatrix.multiplyMatrices(matrix,shift.makeTranslation(.082*Math.sin(steer),0,0));
      rack(rackMatrix);
    }
    for(let j=0;j<2;j++){
      const i=(frontAxle?0:2)+j,{hub,rest,sign:s}=wheels[i];
      hub.position.copy(rest).applyMatrix4(matrix);
      steerQ.setFromAxisAngle(steeringAxis,j?steerRight:steerLeft);
      hub.quaternion.copy(axisQ).multiply(steerQ);
      if(!changed)continue;
      if(frontAxle) {
        a.set(s>0?.445:-.445,.3678,1.5767).applyMatrix4(matrix);
        b.set(-s*.143,.001,-.007).applyQuaternion(hub.quaternion).add(hub.position);
        couplers.tube(j*3,a,b,.024);
        couplers.tube(j*3+1,b,hub.position,.035);
        c.set(s>0?.4577:-.4553,.3897,1.7832).applyMatrix4(rackMatrix);
        d.set(s>0?-.1482:.1512,.051,.1989).applyQuaternion(hub.quaternion).add(hub.position);
        couplers.tube(j*3+2,c,d,.009);
      } else {
        a.set(s*.64,.3837,-1.3125).applyMatrix4(matrix);
        couplers.tube(6+j,a,hub.position,.027);
      }
    }
  }
  let lastFL,lastFR,lastRL,lastRR,lastLeft,lastRight,disposed=false;
  // Sample only updated corners. A missing packet must not feed the last
  // solved axle roll back into the next steering or suspension measurement.
  function sample(pivot){
    const wheel=byPivot.get(pivot);
    if(!wheel || disposed)return;
    wheel.travel=clamp(pivot.position.y-wheel.rest.y,.125);
    wheel.angle=clamp(pivot.rotation.y,.66);
  }
  function update(){
    if(disposed)return;
    const fl=wheels[0].travel,fr=wheels[1].travel,rl=wheels[2].travel,rr=wheels[3].travel;
    const steerLeft=wheels[0].angle,steerRight=wheels[1].angle;
    const moved=fl!==lastFL||fr!==lastFR||rl!==lastRL||rr!==lastRR;
    // The normal wheel pass rewrites the pivots on every packet. Always
    // restore their axle attitude, but keep idle vertex buffers untouched.
    const changed=moved||steerLeft!==lastLeft||steerRight!==lastRight;
    axle(front,fl,fr,true,steerLeft,steerRight,changed);
    axle(rear,rl,rr,false,0,0,changed);
    if(!changed)return;
    if(moved) {
      frontHousing(front);frontLeaves(front);frontShaft(front);
      rearHousing(rear);rearLeaves(rear);rearShaft(rear);
      for(const shock of frontShock)shock(front);
      for(const shock of rearShock)shock(rear);
    }
    if(!fl&&!fr&&!rl&&!rr&&!steerLeft&&!steerRight)parts.reset();
    else parts.flush();
    couplers.flush();
    lastFL=fl;lastFR=fr;lastRL=rl;lastRR=rr;lastLeft=steerLeft;lastRight=steerRight;
  }
  update();
  return {sample,update,dispose(){
    if(disposed)return;
    disposed=true;
    for(const {hub,rest} of wheels){
      hub.position.copy(rest);
      hub.quaternion.identity();
    }
    restoreFrame();
    couplers.dispose();
    link.geometry=source;
    mutable.dispose();
  }};
}
