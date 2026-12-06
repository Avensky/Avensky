import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

// Normalised broadleaf silhouette for a 2.6 m bed tree. Bark, forked limbs,
// shaded inner leaves and the ground planting share the same instanced draw.
export function streetTree(distant=false, speciesSeed?:number){
  const xyz:number[]=[],colors:number[]=[],indices:number[]=[];
  let seed=speciesSeed ?? 71;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function vertex(p:Vector3,r:number,g:number,b:number){
    xyz.push(p.x*.92,Math.max(0,p.y),p.z*.92);colors.push(r,g,b);
    return xyz.length/3-1;
  }
  function limb(a:Vector3,b:Vector3,r:number){
    const axis=b.clone().sub(a).normalize(),u=axis.clone().cross(new Vector3(1,0,0)).normalize();
    const v=axis.clone().cross(u),base=xyz.length/3;
    for(let j=0;j<6;j++){
      const t=j*Math.PI/3,dir=u.clone().multiplyScalar(Math.cos(t)*r).addScaledVector(v,Math.sin(t)*r);
      const k=base+j*2,next=base+(j+1)%6*2;
      vertex(a.clone().add(dir),1.06,.28,.31);
      vertex(b.clone().addScaledVector(dir,.46),1.9,.57,.48);
      indices.push(k,next,k+1,k+1,next,next+1);
    }
  }
  function crown(center:Vector3,r:number,h:number){
    const base=xyz.length/3,n=distant?6:9,rows=distant?3:5;
    for(let i=0;i<=rows;i++)for(let j=0;j<n;j++){
      const t=j*Math.PI*2/n+.37*i,lat=Math.PI*(i/rows-.5);
      const span=r*Math.cos(lat)*(.81+.19*random()),shade=(.45+random()*.46+i*.11);
      const p=center.clone().add(new Vector3(Math.cos(t)*span,h*Math.sin(lat),Math.sin(t)*span));
      vertex(p,shade*1.06,shade,shade*.83);
      const k=base+i*n+j,l=base+i*n+(j+1)%n;
      if(i<rows){
        // At either pole the ring collapses to a point. Far crowns need one
        // cap triangle per segment there, versus two on an interior strip.
        if(!distant || i>0)indices.push(k,k+n,l);
        if(!distant || i<rows-1)indices.push(l,k+n,l+n);
      }
    }
  }
  limb(new Vector3(),new Vector3(.02,.68,.01),.046);
  if(distant && speciesSeed===undefined){
    crown(new Vector3(0,.706,0),.5,.294);
  }else if(distant){
    // Three offset lobes and a top crown keep the species' forked outline
    // recognizable at distance while the close mesh carries its leaf sprays.
    const phase=random()*Math.PI*2;
    for(let i=0;i<3;i++){
      const t=phase+i*2.4, p=new Vector3(Math.cos(t)*.21,.58+i*.09,Math.sin(t)*.21);
      limb(new Vector3(0,.34+i*.07,0),p,.018);
      crown(p,.225+random()*.04,.14);
    }
    crown(new Vector3(.02,.84,0),.27,.16);
  }
  else{
    for(let i=0;i<9;i++){
      const t=i*2.4,x=Math.cos(t)*.238,z=Math.sin(t)*.238;
      const p=new Vector3(x,.54+i*.035,z);
      limb(new Vector3(.012,.32+i*.035,0),p,.024);
      crown(p,.21+random()*.046,.115+random()*.055);
    }
    crown(new Vector3(.035,.847,-.01),.31,.153);
    // Leaf sprays soften the canopy outline without transparent cards.
    for(let i=0;i<640;i++){
      const t=6.283*random(),y=random()*.51+.455,r=(.25+.225*random())*Math.sqrt(1-((y-.71)/.3)**2);
      const x=r*Math.cos(t),z=r*Math.sin(t),s=random()*.6+y*.94;
      const k=vertex(new Vector3(x,y,z),s*.6,s*.68,s*.56);
      vertex(new Vector3(x+.046*Math.cos(t+1),y+.02,z+.046*Math.sin(t+1)),s,s,s*.86);
      vertex(new Vector3(x+.065*Math.cos(t),y+.038*random(),z+.065*Math.sin(t)),s*1.65,s*1.4,s);
      indices.push(k,k+1,k+2);
    }
    for(let i=0;i<90;i++){
      const x=(random()-.5)*.35,z=(random()-.5)*.35,t=random()*6.283;
      const k=vertex(new Vector3(x,0,z),.28,.43,.29);
      vertex(new Vector3(x+.022,.002,z+.012),.58,.81,.41);
      vertex(new Vector3(x+.07*Math.sin(t),.024+.054*random(),z+.07*Math.cos(t)),2,1.57,.55);
      indices.push(k,k+1,k+2);
    }
  }
  const mesh=new BufferGeometry();
  mesh.setAttribute("position",new Float32BufferAttribute(xyz,3));
  mesh.setAttribute("color",new Float32BufferAttribute(colors,3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}
