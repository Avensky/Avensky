import { Mesh, MeshStandardMaterial, type Box3, type Object3D } from "three";
import { centennialPatrolId, coloradoPatrolId, crewPatrolId, type PickupPatrol } from "./pickupPatrol.ts";

export type RoofFit = [feet:number, height:number, z:number];
export type GuardFit = { x:number; y:number; z:number; h:number; anchor:number; middle?:number };
type Socket = { group:string; mesh:string; vertices:number; y:number; z:number };
export type CrewFit = {
  shell:string;
  paint:string;
  panels:Record<string,readonly number[]>;
  // Position of the printed front-door title and height of the artwork above the sill.
  door:number;
  base:number;
  edge:number;
  roof:RoofFit;
  guard:GuardFit;
  rack?:Socket & { bar:RoofFit };
  bumper?:Socket & { bare?:GuardFit };
};

export const crewFits = new Map<string,CrewFit>([
  [coloradoPatrolId, {
    shell:"Colorado_Z71", paint:"Street_Paint",
    panels:{Colorado_Body:[4164], Left_Paint:[524], Right_Paint:[524]},
    door:.61, base:.52, edge:.815,
    roof:[.45,1.962,.1],
    rack:{group:"Colorado_Roof_Bar",mesh:"Roof_Spots",vertices:1222,y:1.952,z:.43,bar:[.45,2.183,.62]},
    bumper:{group:"Colorado_Bumper_Front",mesh:"Front_Guard",vertices:1118,y:.8,z:2.7},
    // The middle tube passes below the center spotlights, between the two outer lamps.
    guard:{x:.4, y:.77, z:3.08, h:.55, anchor:2.89, middle:.13},
  }],
  [centennialPatrolId, {
    shell:"Centennial_CrewCab", paint:"CEN_Paint",
    panels:{CEN_Body:[8210], CEN_DoorLeft:[642], CEN_DoorRight:[643]},
    door:.66, base:.625, edge:.91,
    roof:[.45,2.135,.1],
    rack:{group:"CEN_ExpeditionRack",mesh:"CEN_RoofBasket",vertices:3025,y:0,z:0,bar:[.45,2.383,.29]},
    bumper:{group:"CEN_Winch",mesh:"CEN_WinchUnit",vertices:467,y:0,z:0,
      bare:{x:.44, y:.9, z:2.905, h:.51, anchor:2.783}},
    guard:{x:.425, y:.79, z:3.005, h:.62, anchor:2.891},
  }],
  [crewPatrolId, {
    shell:"F150_Crew_Cab", paint:"Street_Paint", panels:{F150_Body:[39734,19644]},
    door:.64, base:.445, edge:.91,
    roof:[.45,1.925,.1],
    guard:{x:.47, y:.57, z:3.085, h:.59, anchor:2.978},
  }],
]);

// The guard and lightbar are attached after the preview measures the stock
// model. Frame both kits once so changing parts never moves the camera.
export function includeCrewPatrolBounds(box:Box3, id:string) {
  if (id!==crewPatrolId) return;
  box.max.z=Math.max(box.max.z,3.25);
  box.max.y=Math.max(box.max.y,2.06);
}

// Cab, police pack and Ridge hardware are authored directly in cab space.
export function seated(node:Object3D, parent:Object3D) {
  return node.parent===parent && node.position.lengthSq()<1e-10 &&
    Math.abs(node.quaternion.w)>1-1e-6 && node.scale.x===1 && node.scale.y===1 && node.scale.z===1;
}

function socketCheck(shell:Object3D, mount:Socket, visible:boolean) {
  const group=shell.getObjectByName(mount.group);
  const mesh=group?.getObjectByName(mount.mesh);
  return ()=>!!group && group.parent===shell && group.visible===visible && mesh instanceof Mesh &&
    mesh.parent===group && mesh.visible && mesh.geometry.attributes.position?.count===mount.vertices &&
    Math.abs(group.position.x)<1e-5 && Math.abs(group.position.y-mount.y)<1e-5 &&
    Math.abs(group.position.z-mount.z)<1e-5 && mesh.position.lengthSq()<1e-10 &&
    Math.abs(group.quaternion.w)>1-1e-6 && Math.abs(mesh.quaternion.w)>1-1e-6 &&
    group.scale.x===1 && group.scale.y===1 && group.scale.z===1 && mesh.scale.x===1 && mesh.scale.y===1 && mesh.scale.z===1;
}

// The patrol bar moves from the rack to the cab when the rack is stowed.
// On the Centennial the lower guard similarly refits to the bumper without the winch.
export function crewMounts(root:Object3D, fit:CrewFit, parts:PickupPatrol) {
  const shell=root.getObjectByName(fit.shell);
  if (!shell || shell.parent!==root || shell.getObjectByName("Border Patrol")) return;
  for (const [name,counts] of Object.entries(fit.panels)) {
    const m=shell.getObjectByName(name);
    if (!(m instanceof Mesh) || !(m.material instanceof MeshStandardMaterial) ||
        m.material.name!==fit.paint || !counts.includes(m.geometry.attributes.position?.count)) return;
  }
  // Both Raptor brackets depend on the stock shell. Paint can change in
  // place, but a moved, detached or replaced body no longer supports them.
  let cabReady:(()=>boolean) | undefined, frontReady:(()=>boolean) | undefined;
  if (fit===crewFits.get(crewPatrolId)) {
    const body=shell.getObjectByName("F150_Body");
    if (!(body instanceof Mesh)) return;
    const geometry=body.geometry;
    cabReady=()=>shell.parent===root && shell.visible && body.visible &&
      body.geometry===geometry && seated(body,shell);
    if (!cabReady()) return;
    if (parts.guard) {
      // The Ridge feet and the lower police mounts land on the bumper,
      // which can move independently of the painted roof and upper mounts.
      const front=shell.getObjectByName("F150_Graphite");
      const insert=front instanceof Mesh ? front.geometry : undefined;
      const far=geometry.attributes.position.count===19644;
      const matched=insert?.attributes.position?.count===(far ? 39671 : 67873) &&
        insert?.index?.count===(far ? 79227 : 197391);
      frontReady=()=>matched && front instanceof Mesh && front.geometry===insert &&
        front.visible && seated(front,shell);
    }
  }
  const rack=fit.rack, bumper=fit.bumper;
  const racked=!!rack && !!shell.getObjectByName(rack.group)?.visible;
  const bare=!!bumper?.bare && !shell.getObjectByName(bumper.group)?.visible;
  const barReady=parts.lightbar && rack && socketCheck(shell,rack,racked);
  const guardReady=parts.guard && bumper && socketCheck(shell,bumper,!bare);
  if ((barReady && !barReady()) || (guardReady && !guardReady())) return;
  return {shell,cabReady,frontReady,barReady,guardReady,roof:racked ? rack.bar : fit.roof,guard:bare ? bumper!.bare! : fit.guard};
}
