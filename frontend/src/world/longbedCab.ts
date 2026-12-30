import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from "three";
import { recoveryParts } from "./recoveryModel.ts";
import { bed, type LongbedFrame } from "./longbedMotion.ts";

const red = "#a3201c", steel = "#8998a5", charcoal = "#202831", black = "#121921", ivory = "#fff3d5";
const rearAxles = [-3.67, -4.66];

// The released TRX has an independent cab with bulkhead and lights.
// AV08 tires are rigid meshes exported directly in metre coordinates. Use
// those vertices without the old wrecker's crane armature, never mutate the
// shared GLB or move its axles in the garage.
function rollingCab(scene:Object3D) {
  const source = scene.getObjectByName("RAM09_Cab");
  if (!source) throw Error("Recovery cab unavailable");
  const cab = source.clone(true);
  const wheels: Group[] = [];
  for (const [side,sign] of [["L",1],["R",-1]] as const) {
    for (const front of [true,false]) {
      const tire = scene.getObjectByName("AV08_"+(front?"F":"R")+side+"_Wheel");
      if (!tire) throw Error("Recovery wheel unavailable");
      const hub = new Group();
      const x = .005+sign*(front ? .937 : .934);
      tire.traverse(node=>{
        if (!(node instanceof Mesh)) return;
        const piece = new Mesh(node.geometry,node.material);
        piece.position.set(-x,-.391,front?-1.759:1.957);
        hub.add(piece);
      });
      if (!hub.children.length) throw Error("Recovery tire has no surfaces");
      for (const z of front?[1.759]:rearAxles) {
        const wheel=hub.clone();
        wheel.position.set(x,bed.tireRadius,z);
        wheels.push(wheel);
        cab.add(wheel);
      }
    }
  }
  return {cab,wheels};
}

export function buildLongbed(scene:Object3D) {
  const {cab,wheels} = rollingCab(scene);
  const root = new Group();
  root.name = "Longbed recovery";
  // No gameplay collision or boarding prompt for the service vehicle.
  root.userData.cameraIgnore = true;
  const {part,drum,join,dispose} = recoveryParts();
  const finish = new MeshStandardMaterial({vertexColors:true,metalness:.37,roughness:.55});
  for(const side of [-1,1]) {
    part(charcoal,side*.46,.48,-2.25,.18,.30,6.14);
    part(black,side*.89,.53,-1.89,.56,.53,2.19);
    part(steel,side*1.172,.53,-1.89,.025,.49,2.13);
    for (let n=0;n<3;n++) {
      const z=-2.59+n*.70;
      part(charcoal,side*1.19,.535,z,.023,.446,.675);
      part(steel,side*1.21,.62,z,.025,.042,.176);
      part(ivory,side*1.207,.353,z,.018,.033,.62);
    }
    part(black,side*.944,.374,-5.16,.53,.48,.035);
    part(red,side*.93,.62,-5.2,.41,.13,.066);
    part(ivory,side*.93,.64,-5.236,.16,.052,.015);
    part(steel,side*.58,.785,bed.roller,.21,.17,.21,0,Math.PI/2,drum);
  }
  for(const z of rearAxles) part(black,0,.385,z,.185,1.91,.185,0,Math.PI/2,drum);
  part(charcoal,0,.53,-5.145,2.36,.18,.12);
  part(charcoal,0,1.968,.16,1.28,.071,.20);
  const frame = new Mesh(join(),finish);
  frame.name="Tandem chassis";
  cab.add(frame);

  // Low dovetail over a reinforced steel channel. Thin the last half metre
  // so the tip clears the road with the plate fully extended.
  part(steel,0,-.006,0,bed.halfWidth*2,.012,bed.length);
  part(charcoal,0,-.066,.32,bed.halfWidth*2,.096,bed.length-.64);
  part(charcoal,0,-.054,-2.95,bed.halfWidth*2,.012,.66,.145);
  for(const side of [-1,1]) {
    part(red,side*1.253,-.062,.285,.086,.112,5.97);
    part(black,side*.814,.003,0,.52,.009,6.46);
    for(let n=0;n<37;n++)
      part(steel,side*.814,.009,n*.175-3.15,.49,.01,.021);
    for(let n=0;n<12;n++) {
      const z = .466*n-2.422;
      part(n%2===0?ivory:"#e84128",side*1.299,-.06,z,.01,.056,.369);
      part("#27303a",side*1.11,.011,z,.083,.009,.106);
    }
    part(red,side*1.16,.43,3.18,.082,.86,.09);
    part(steel,side*.894,.48,3.18,.032,.89,.046,0,-side*.55);
    part(steel,side*.18,.28,3.04,.06,.36,.36,0,Math.PI/2,drum);
  }
  for(const y of [.16,.53,.86]) part(red,0,y,3.18,2.39,.08,.10);
  part(black,0,.28,3.04,.25,.324,.25,0,Math.PI/2,drum);
  const deck = new Mesh(join(),finish);
  deck.name="Hydraulic rollback deck";
  dispose();
  root.add(cab,deck);

  const bulb = new BoxGeometry(.56,.089,.176);
  const banks = [-1,1].map(side=>{
    const bank = new Mesh(bulb,new MeshBasicMaterial({toneMapped:false}));
    bank.position.set(side*.301,2.045,.16);
    cab.add(bank);
    return bank;
  });
  const tube = new CylinderGeometry(1,1,1,12);
  const ram = new Mesh(tube,new MeshStandardMaterial({color:"#d5e1eb",metalness:.66}));
  const cable = new Mesh(tube,new MeshStandardMaterial({color:"#5d4938",metalness:.4}));
  root.add(ram,cable);
  function line(mesh:Mesh,radius:number,y:number,z:number,ty:number,tz:number) {
    const length=Math.hypot(ty-y,tz-z);
    mesh.visible = length>.015;
    mesh.position.set(0,(y+ty)/2,(z+tz)/2);
    mesh.rotation.x=Math.atan2(tz-z,ty-y);
    mesh.scale.set(radius,length,radius);
  }
  function update(f:LongbedFrame, seconds:number, steady:boolean) {
    cab.position.z=f.cabZ;
    for (const wheel of wheels) wheel.rotation.x=(f.cabZ-bed.start)/bed.tireRadius;
    deck.position.set(0,f.centerY,f.centerZ);
    deck.rotation.x=-f.pitch;
    const bank = steady ? 0 : Math.sin(seconds*2*Math.PI/1.4);
    banks.forEach((lamp,i)=>lamp.material.color.setRGB(1,.52+(i===0?bank:-bank)*.35,.025));
    line(ram,.066,.49,f.cabZ-.70,f.winchY-.46,f.winchZ);
    line(cable,.018,f.winchY,f.winchZ,f.hookY,f.hookZ);
  }
  return {root,update,dispose() {
    frame.geometry.dispose(); deck.geometry.dispose(); finish.dispose();
    bulb.dispose(); tube.dispose();
    for(const mesh of [ram,cable,...banks]) mesh.material.dispose();
  }};
}
