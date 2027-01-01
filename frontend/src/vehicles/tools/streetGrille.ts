import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, type Object3D } from 'three';

// The model's cast grille retains letter-shaped hollows in the centre band.
// Follow its curve across the nose with five dark, bevelled horizontal vanes.
export function fitStreetGrille(id:string,root:Object3D) {
  if(id!=="review-cars3-ford-f-150-raptor")return;
  // The bed repair changes the shared graphite mesh counts, not the nose.
  const insert=root.getObjectByName("F150_Graphite");
  if(!(insert instanceof Mesh) || insert.parent?.name!=="F150_Single_Cab" ||
      !((insert.geometry.index?.count===196398 && insert.geometry.attributes.position?.count===67717) ||
        (insert.geometry.index?.count===195867 && insert.geometry.attributes.position?.count===67722)) ||
      !(insert.material instanceof MeshStandardMaterial) || insert.material.name!=="Graphite" ||
      insert.getObjectByName("Street grille"))return;
  const points:number[]=[],indices:number[]=[];
  for(let i=0;i<=36;i++){
    const x=(i/18-1)*.552;
    const z=2.583-.179*x*x-.03*Math.max(0,(Math.abs(x)-.505)/.047);
    const profile=[[.921,-.067],[.927,-.007]];
    for(let row=0;row<5;row++){
      const y=.928+row*.027;
      profile.push([y,-.001],[y+.004,.005],[y+.008,.005],[y+.014,0],[y+.027,0]);
    }
    profile.push([1.069,-.007],[1.071,-.067]);
    for(let j=0;j<profile.length;j++){
      const k=points.length/3, prev=k-profile.length;
      points.push(x-.006,profile[j][0],z+profile[j][1]);
      if(i && j)indices.push(prev-1,k-1,k,prev-1,k,prev);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(points,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const grille=new Mesh(g,insert.material);
  grille.name="Street grille";
  insert.add(grille);
  return ()=>{grille.removeFromParent();g.dispose();};
}
