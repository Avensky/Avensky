import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { hotelDel, hotelDelYaw } from "../worldBuilder/roads/hotelDel.ts";
import { reliefSampler } from "./regionalBackdrop.ts";
import { hotelDelFaces } from "./hotelDelArchitecture.ts";

export function createHotelDelLandmark(root:Group) {
  type HotelMesh = Mesh<BufferGeometry,MeshStandardMaterial>;
  let mesh:HotelMesh | undefined;
  function release() {
    if (!mesh) return;
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
    mesh=undefined;
  }
  function build() {
    const positions:number[]=[], colors:number[]=[], color=new Color();
    for(const face of hotelDelFaces()) {
      color.set(face.color);
      for(let i=2;i<face.vertices.length;i++) {
        positions.push(...face.vertices[0],...face.vertices[i-1],...face.vertices[i]);
        for(let j=0;j<3;j++)colors.push(color.r,color.g,color.b);
      }
    }
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
    geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const shell=new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.82}));
    shell.name="Hotel del Coronado · historic exterior";
    shell.rotation.y=hotelDelYaw;
    shell.raycast=()=>{}; // Scenery never owns a road or interaction hit.
    root.add(shell);
    return shell;
  }
  return {
    replace(eyeX:number,eyeZ:number,layers:readonly {layer:number; geometry:BufferGeometry}[]) {
      const [x,z]=hotelDel.point;
      if(!layers.length || Math.hypot(eyeX-x,eyeZ-z)>2100) { release();return; }
      // Only the loaded coastal relief may seat the landmark. The rendered
      // ground may have been lowered around the installed streets.
      const ground=layers[0];
      const floor=ground.layer===5 ? reliefSampler(ground.geometry)(x,z) : NaN;
      if(!Number.isFinite(floor) || floor<0) { release();return; }
      mesh??=build();
      mesh.position.set(x,floor,z);
    },
    dispose:release,
  };
}
