import {BoxGeometry,BufferGeometry,CanvasTexture,Color,Float32BufferAttribute,Group,
  InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,MeshStandardMaterial,PlaneGeometry,SRGBColorSpace} from "three";
import sites from "../../../avenlab-server/src/world/ibWorkshops.json" with {type:"json"};

// Per-site batches keep frustum culling local. Repeated panels, tools, beams
// and painted details share a single unit cube, material and instance buffer.
export function workshopInstances(site:typeof sites[number],cube:BoxGeometry,material:MeshStandardMaterial){
  const mesh=new InstancedMesh(cube,material,site.boxes.length);
  const transform=new Matrix4(),color=new Color();
  site.boxes.forEach(({center:[x,y,z],size:[a,b,c],color:tint},i)=>{
    mesh.setMatrixAt(i,transform.makeScale(a,b,c).setPosition(x-site.x,y-site.y,z-site.z));
    mesh.setColorAt(i,color.set(tint));
  });
  mesh.position.set(site.x,site.y,site.z);
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.computeBoundingSphere();
  return mesh;
}
export function workshopStream(root:Group){
  const cube=new BoxGeometry(),material=new MeshStandardMaterial({roughness:.74});
  const concrete=new MeshStandardMaterial({color:0xa8a69c,roughness:.95});
  const active=new Map<string,()=>void>();
  function mount(site:typeof sites[number]){
    const {x,y,z,h,dx,dz,name}=site;
    const solids=workshopInstances(site,cube,material);
    const floor=new BufferGeometry();
    floor.setAttribute("position",new Float32BufferAttribute(site.faces.flat(2),3));
    floor.computeVertexNormals();
    const apron=new Mesh(floor,concrete);
    apron.receiveShadow=true;
    const canvas=document.createElement("canvas");
    canvas.width=1024;canvas.height=128;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#192d30";ctx.fillRect(0,0,1024,128);
    ctx.textAlign="center";ctx.fillStyle="#fff5d7";ctx.font="bold 93px sans-serif";
    ctx.fillText(name.toUpperCase(),512,98,960);
    const texture=new CanvasTexture(canvas);
    texture.colorSpace=SRGBColorSpace;
    const sign=new Mesh(new PlaneGeometry(4,.5),new MeshBasicMaterial({map:texture}));
    sign.position.set(x-dx*.06,y+h+.27,z-dz*.06);
    sign.rotation.y=Math.atan2(-dx,-dz);
    root.add(solids,apron,sign);
    active.set(name,()=>{
      root.remove(solids,apron,sign);
      solids.dispose();floor.dispose();texture.dispose();sign.geometry.dispose();sign.material.dispose();
      active.delete(name);
    });
  }
  return {
    update(x:number,z:number){
      for(const site of sites){
        const distance=Math.hypot(x-site.x,z-site.z);
        const remove=active.get(site.name);
        if(remove && distance>720)remove();
        if(!remove && distance<640)mount(site);
      }
    },
    dispose(){
      for(const remove of active.values())remove();
      cube.dispose();material.dispose();concrete.dispose();
    }
  };
}
