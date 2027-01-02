import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, type Object3D } from 'three';

// The model's cast grille retains letter-shaped hollows in the centre band.
// Follow its curve across the nose with five dark, bevelled horizontal vanes.
export function fitStreetGrille(id:string,root:Object3D) {
  const crew=id==="review-f150-raptor-crew";
  if(!crew && id!=="review-cars3-ford-f-150-raptor")return;
  // The bed repair changes the shared graphite mesh counts, not the nose.
  const insert=root.getObjectByName("F150_Graphite");
  if(!(insert instanceof Mesh) || insert.parent?.name!==(crew?"F150_Crew_Cab":"F150_Single_Cab") ||
      !(insert.material instanceof MeshStandardMaterial) || insert.material.name!=="Graphite" ||
      insert.getObjectByName("Street grille"))return;
  const position=insert.geometry.attributes.position, count=insert.geometry.index?.count;
  if(position?.itemSize!==3)return;
  if(crew){
    // The two Crew meshes have different vertex orders. Pin the centre and
    // both ends of the cast band before seating the vanes on either model.
    const distant=count===79227 && position.count===39671;
    if(!distant && !(count===197391 && position.count===67873))return;
    const near=(i:number,x:number,y:number,z:number)=>Math.hypot(
      position.getX(i)-x,position.getY(i)-y,position.getZ(i)-z)<.0005;
    if(!near(distant?6336:21860,.00264,.95443,2.96673) ||
       !(distant ? near(6270,-.47508,1.04472,2.91911) && near(6471,.48298,.95363,2.92215)
                 : near(28975,-.495,.95363,2.91992) && near(15362,.48198,.95363,2.92226)))return;
  }else if(!((count===196398 && position.count===67717) || (count===195867 && position.count===67722)))return;
  const points:number[]=[],indices:number[]=[];
  for(let i=0;i<=36;i++){
    const x=(i/18-1)*.552;
    const z=2.583+(crew ? .39 : 0)-.179*x*x-.03*Math.max(0,(Math.abs(x)-.505)/.047);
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
