import {BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh, MeshStandardMaterial,
  MeshBasicMaterial, Object3D, SphereGeometry, Sphere, Vector3} from "three";
import {workPhase} from "./stormWorks.ts";

// Coordinates in the closure frame. +Z faces the shoulder, -Z is the bypass.
// Static pieces are uploaded once. Only the workers, tools and lights move.
export function buildWorkZone() {
  const root = new Group();
  const cube = new BoxGeometry(), round = new CylinderGeometry(.5,.5,1,12);
  const ball = new SphereGeometry(.5,12,8), cone = new CylinderGeometry(.12,.5,1,12);
  const paint = new MeshStandardMaterial({roughness:.76});
  const light = new MeshBasicMaterial({toneMapped:false});
  const batches: InstancedMesh[] = [];
  const item = new Object3D(), color = new Color();
  function batch(geometry: typeof cube | typeof round | typeof ball, capacity: number, lit=false) {
    const mesh = new InstancedMesh(geometry,lit ? light : paint,capacity);
    mesh.count = 0;
    mesh.boundingSphere = new Sphere(new Vector3(),15);
    batches.push(mesh);
    root.add(mesh);
    return mesh;
  }
  function put(mesh:InstancedMesh, tint:string, x:number,y:number,z:number,w:number,h:number,d:number,
    rz=0,rx=0,ry=0) {
    item.position.set(x,y,z);
    item.scale.set(w,h,d);
    item.rotation.set(rx,ry,rz);
    item.updateMatrix();
    mesh.setColorAt(mesh.count,color.set(tint));
    mesh.setMatrixAt(mesh.count++,item.matrix);
  }
  const boxes=batch(cube,260), tires=batch(round,32), cones=batch(cone,32);
  const reflect=batch(cube,100,true), flash=batch(cube,12,true);
  const rubble=batch(cube,32), surface=batch(cube,28), people=batch(cube,100), heads=batch(ball,16);
  const ink="#20282e", orange="#ff5919", white="#f7f7e9", gold="#ffba18", steel="#687782";
  for (const side of [-1,1]) {
    // Alternating reflective stripes and two chevrons pointing toward the free side.
    const x=side*12.85;
    for (const z of [-2.6,0,2.6]) {
      put(boxes,ink,x,.07,z,.64,.14,.48);
      put(boxes,steel,x,.65,z,.1,1.24,.11);
      if(z!==0) put(flash,gold,x,1.36,z,.15,.19,.17);
    }
    for (const y of [.44,.91]) {
      put(boxes,white,x,y,0,.13,.28,6.24);
      for (let i=-5;i<=5;i++) put(reflect,orange,x+side*.072,y,i*.54,.025,.31,.24,0,-.52*side);
    }
    put(boxes,ink,x,1.71,0,.14,.96,2.18);
    for (const offset of [-.3,.43]) for (const sign of [-1,1])
      put(reflect,gold,x+side*.08,1.71+sign*.19,offset,.04,.13,.63,0,-sign*.66);
    for (let i=-5;i<=5;i++) {
      const z=side*3.02;
      put(boxes,ink,i*2.22,.044,z,.39,.088,.37);
      put(cones,orange,i*2.22,.415,z,.35,.69,.35);
      put(tires,white,i*2.22,.48,z,.207,.13,.207);
    }
  }
  // Road maintenance flatbed with a tool chest, high visibility tail and beacon bar.
  put(boxes,"#23282b",6,.019,1,6.3,.025,2.62);
  put(boxes,ink,6,.54,1,6.1,.36,2.15);
  put(boxes,"#e39613",4.21,1.04,1,2.62,.81,2.17);
  put(boxes,"#234257",4.63,1.84,1,1.73,.86,2.07);
  put(boxes,white,4.63,2.31,1,1.9,.16,2.17);
  put(boxes,ink,4.63,2.46,1,.38,.12,1.6);
  for (const sign of [-1,1]) {
    put(boxes,white,5.43,1.82,1+sign*1.02,.14,.88,.09);
    put(boxes,white,3.83,1.82,1+sign*1.02,.12,.88,.09);
    put(boxes,ink,3.89,1.66,1+sign*1.22,.24,.3,.18);
    put(flash,gold,4.63,2.61,1+sign*.55,.33,.22,.5);
    put(reflect,"#fff1bc",2.88,1.09,1+sign*.75,.06,.26,.47);
    put(boxes,steel,7.26,1.012,1+sign*1.03,3.36,.52,.1);
    put(reflect,gold,7.26,1,1+sign*1.09,3.3,.085,.03);
    for(const x of [4,7.98]) {
      put(tires,"#151b20",x,.49,1+sign*1.04,.96,.38,.96,0,Math.PI/2);
      put(tires,steel,x,.49,1+sign*1.24,.51,.05,.51,0,Math.PI/2);
    }
  }
  put(boxes,steel,7.26,.78,1,3.4,.17,2.09);
  put(boxes,orange,6,1.24,1,.74,.94,1.94);
  put(boxes,ink,2.886,1.01,1,.074,.41,.92);
  for(let i=0;i<8;i++) put(boxes,i%2?orange:white,8.97,1,.09+i*.26,.1,.55,.26);
  for(let i=0;i<24;i++) {
    const x=-4+Math.sin(i*12.13)*3.65,z=Math.cos(i*2.7)*1.68;
    if(Math.hypot(x+1.7,z-1.12)>.87 && Math.hypot(x+6.3,z+1.12)>.87) put(rubble,i%3?"#615546":"#998166",x,.14,z,.29+i%5*.15,.19+i%4*.086,.34,.19,.15,i);
    put(surface,"#292d31",x,.023,z,1.7,.028,.087,0,0,i*.87);
  }
  const patch=batch(cube,1);
  put(patch,"#36393b",-4,.026,0,8.9,.035,4.22);
  const crew=[boxes,tires,cones,reflect,people,heads];
  let previous=-1;
  function update(elapsed:number,still:boolean,paved:boolean) {
    for(const mesh of crew) mesh.visible=elapsed>=0;
    const phase=workPhase(elapsed);
    rubble.visible=phase==="clear";
    surface.visible=phase!=="inspect" && paved;
    patch.visible=phase==="inspect" && paved;
    const tick=still?0:Math.floor(elapsed*24);
    flash.visible=elapsed>=0 && (still || tick%24<13);
    if(elapsed<0)return;
    const key=tick*3+(phase==="clear"?0:phase==="patch"?1:2);
    if(previous===key)return;
    previous=key;
    people.count=heads.count=0;
    for(const sign of [-1,1]) {
      const t=tick/24*4.8+sign;
      const working=phase!=="inspect";
      const sway=working?.11*Math.sin(t):0;
      const x=-4+sign*2.3, z=sign*1.12;
      for(const leg of [-1,1]) {
        put(people,ink,x+leg*.16,.1,z,.23,.19,.34);
        put(people,"#253752",x+leg*.14,.49,z,.19,.74,.23,-leg*.095);
        put(people,white,x+leg*.16,.28,z,.2,.079,.24);
      }
      const cx=x-sign*(working?.16+sway:0), cy=1.1-sway*.52;
      const lean=working?sign*(.34+sway):0;
      put(people,sign>0?orange:"#d2ed3b",cx,cy,z,.51,.65,.34,lean);
      for(const dy of [-.17,-.055]) put(people,white,cx-Math.sin(lean)*dy,cy+dy,z,.524,.052,.36,lean);
      for(const side of [-1,1]) put(people,white,cx+.09*side-sign*.057,cy+.13,z,.052,.32,.357,lean);
      const hx=cx-sign*(working?.17:0);
      put(heads,sign>0?"#ab694a":"#744936",hx,cy+.443,z,.31,.38,.32);
      put(heads,gold,hx,cy+.602,z,.39,.25,.38);
      put(people,gold,hx-sign*.03,cy+.545,z,.45,.045,.4);
      for(const hand of [-1,1]) {
        const armX=cx-sign*.262;
        put(people,"#253752",armX,cy+.06,z+hand*.157,.16,.49,.16,-sign*.74);
        put(people,ink,armX-sign*.17,cy-.114,z+hand*.136,.173,.18,.17);
      }
      if(working) {
        const tool=cx-sign*.46;
        put(people,steel,tool,.55,z,.062,1.08,.062);
        put(people,ink,tool,cy-.1,z,.11,.085,.58);
        put(people,phase==="clear"?steel:orange,tool,.236,z,.27,.35,.34);
        put(people,ink,tool,.071,z,.43,.092,.52);
      }
    }
    for(const mesh of [people,heads]) {
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  }
  return {root,update,dispose(){
    for(const mesh of batches)mesh.dispose();
    for(const asset of [cube,round,cone,ball,paint,light])asset.dispose();
  }};
}
