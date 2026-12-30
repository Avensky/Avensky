import { BoxGeometry, CylinderGeometry, MeshStandardMaterial } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { combine, sweep } from "../worldBuilder/props/californiaArm.ts";

// The highway kit embeds its lights in full road meshes. Use the measured
// base-to-lens vector of kit-highway_25_wide_straight_level in highway-lamps.json.
// On a signal the origin is the socket at the top of the existing pole.
export const roadway = { reach:3.265, height:9.6008 };
export const intersection = { reach:4.57, height:3.35 };

export function palmLampModel(mast:boolean) {
  const {reach,height}=mast ? intersection : roadway;
  const rise=mast ? 1.12 : 1.57, shoulder=height+.12-rise;
  const shaft=(top:number,bottom:number,lo:number,hi:number)=>
    new CylinderGeometry(top,bottom,hi-lo,12).translate(0,(lo+hi)/2,0);
  const end=reach-.33;
  // Taper up from the splice into a level slip fitter. The long arm on
  // the existing signal post clears the sign blade and signal hangers.
  const metal=[
    shaft(.076,mast ? .116 : .12,0,shoulder+.12),
    shaft(.089,.091,shoulder-.10,shoulder+.14),
    shaft(.082,.096,shoulder+.14,shoulder+.19),
    sweep(end,x=>height+.12-rise*(1-x/end)**2,.063,.038),
    new CylinderGeometry(.055,.055,.24,10).rotateZ(Math.PI/2).translate(end,height+.12,0),
    new RoundedBoxGeometry(.94,.17,.41,1,.075).translate(reach-.09,height+.122,0),
    new CylinderGeometry(.042,.055,.06,10).translate(reach-.31,height+.224,0),
  ];
  if(mast) {
    metal.push(shaft(.145,.155,-.23,.12),shaft(.127,.145,.12,.19));
  } else {
    metal.push(shaft(.222,.23,-.09,.085),shaft(.141,.198,.085,.42),
      new BoxGeometry(.035,.29,.136).translate(-.118,.79,0));
    for(const x of [-.14,.14]) for(const z of [-.14,.14])
      metal.push(new CylinderGeometry(.024,.024,.08,6).translate(x,.113,z));
  }
  const body=combine(metal);
  const lens=combine([new RoundedBoxGeometry(.54,.08,.297,1,.036).translate(reach,height+.04,0)]);
  // The street renderer maps local -Z onto the inward curb normal.
  const geometry=mergeGeometries([body,lens],true).rotateY(Math.PI/2);
  body.dispose();
  lens.dispose();
  const frame=new MeshStandardMaterial({color:0xb7bec3,metalness:.32,roughness:.53});
  const glass=new MeshStandardMaterial({color:0xd4dce1,emissive:0xffebcf,emissiveIntensity:0});
  return {geometry,frame,glass,dispose() {
    geometry.dispose();
    frame.dispose();
    glass.dispose();
  }};
}
