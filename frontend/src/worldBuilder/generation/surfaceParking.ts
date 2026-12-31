import { colliderBox } from "./excavation.ts";

export type Site = {x:number;z:number;w:number;d:number;yaw:number;y:number};

export function local(site: Site, u: number, v: number): [number,number] {
  const a = site.yaw*Math.PI/180;
  return [site.x + u*Math.cos(a) + v*Math.sin(a),site.z - u*Math.sin(a) + v*Math.cos(a)];
}
export function clearance(s: Site, x: number, z: number) {
  const a=s.yaw*Math.PI/180, dx=x-s.x,dz=z-s.z;
  return Math.hypot(Math.max(0,Math.abs(dx*Math.cos(a)-dz*Math.sin(a))-s.w/2),
    Math.max(0,Math.abs(dx*Math.sin(a)+dz*Math.cos(a))-s.d/2));
}

export function laidLot(id:string, name:string, s:Site, rows=2) {
  const base=colliderBox(id+"-apron","garage-apron",[s.x,s.y-.22,s.z],[s.w,.22,s.d],"#62666a",s.yaw);
  base.name=name+" · parking aisle";
  const objects=[base], count=Math.floor((s.w-4)/2.9);
  for(const side of rows===2?[-1,1]:[-1]){
    for(let i=0;i<count;i++){
      const u=(i-(count-1)/2)*2.9, v=side*(s.d/2-2.9), [x,z]=local(s,u,v);
      const bay=colliderBox(id+"-bay-"+(side<0?"n":"s")+i,"parking-bay",[x,s.y+.008,z],
        [2.9,.02,5.3],"#e4dece",s.yaw+(side<0?180:0),false);
      // Return poses use the bay pivot. The stripes sit outside the car.
      bay.parts[0].position=[-.49,.5,0]; bay.parts[0].size=[.034,1,1];
      bay.parts.push({shape:"box",position:[0,.5,.49],size:[1,1,.018],solid:false});
      if(i===0||i===count-1)bay.parts.push({shape:"box",position:[.49,.5,0],size:[.034,1,1],solid:false});
      bay.name=name+" · "+(side<0?"N":"S")+(i+1);
      objects.push(bay);
    }
  }
  return objects;
}
