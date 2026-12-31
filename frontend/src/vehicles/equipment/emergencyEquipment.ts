// Candidate equipment library, independent of saved cars and live admission.
// All dimensions and anchors use the normalized chassis frame in metres,
// bottom-centred, +Z forward. A socket is a measured free volume, not a guess.
export type ServiceRole = "law" | "ems" | "fire" | "recovery";
export type SocketKind = "roof-bar" | "speaker" | "medical-cargo";
export type Vector3Tuple = readonly [number, number, number];
type Part = {
  label: string; socket: SocketKind; roles: readonly ServiceRole[];
  size: Vector3Tuple; colors?: readonly [number, number, number];
  siren?: true; feet?: true;
};
export const emergencyEquipment = {
  "led-patrol-bar": {label:"Patrol LED light bar",socket:"roof-bar",roles:["law"],size:[1.137,.14,.205],colors:[0xff102a,0x1476ff,0xffffff],feet:true},
  "led-rescue-bar": {label:"Rescue LED light bar",socket:"roof-bar",roles:["ems","fire"],size:[1.137,.14,.205],colors:[0xff102a,0xff102a,0xff102a],feet:true},
  "led-recovery-bar": {label:"Recovery amber light bar",socket:"roof-bar",roles:["recovery"],size:[1.137,.14,.205],colors:[0xff9b12,0xff9b12,0xff9b12],feet:true},
  "compact-siren-speaker": {label:"Compact siren speaker",socket:"speaker",roles:["law","ems","fire"],size:[.23,.16,.18],siren:true},
  "medical-response-case": {label:"Medical response case",socket:"medical-cargo",roles:["ems","fire"],size:[.45,.29,.29]},
  "folding-stretcher": {label:"Folding stretcher",socket:"medical-cargo",roles:["ems","fire"],size:[.56,.24,1.95]},
} as const satisfies Record<string,Part>;
export type EquipmentId = keyof typeof emergencyEquipment;
export type EquipmentSocket = {
  id:string; kind:SocketKind;
  // bottom centre and clear dimensions (width, height, length).
  origin:Vector3Tuple; clear:Vector3Tuple;
  // half-distance of the two measured mounting feet; roof bars only.
  feet?:number;
};
export type EquipmentSurvey = {
  vehicleId:string; assetSha256:string; role:ServiceRole;
  sockets:readonly EquipmentSocket[];
};
export type EquipmentSelection = {part:EquipmentId; socket:string};
export type FittedEquipment = { part:EquipmentId; socket:EquipmentSocket };
export type EquipmentPlan = {ok:true; items:readonly FittedEquipment[]}
  | {ok:false; reason:string};

const validTuple = (v:Vector3Tuple, positive=false) => Array.isArray(v) && v.length===3 &&
  v.every(n=>Number.isFinite(n) && (positive ? n>0 && n<=20 : Math.abs(n)<=20));
const validDigest = (v:string) => /^[0-9a-f]{64}$/.test(v);
const roles = ["law","ems","fire","recovery"];
const kinds = ["roof-bar","speaker","medical-cargo"];
const own = (key:string):key is EquipmentId => Object.prototype.hasOwnProperty.call(emergencyEquipment,key);
const fail = (reason:string):EquipmentPlan=>({ok:false,reason});
const fitPart = (key:EquipmentId):Part=>emergencyEquipment[key];
export function equipmentPart(key:EquipmentId):Part { return fitPart(key); }

function overlaps(a:FittedEquipment,b:FittedEquipment) {
  const ax=a.socket.origin,bx=b.socket.origin,as=fitPart(a.part).size,bs=fitPart(b.part).size;
  return [0,1,2].every(i=>{
    const alo=ax[i]-(i===1?0:as[i]/2), ahi=ax[i]+(i===1?as[i]:as[i]/2);
    const blo=bx[i]-(i===1?0:bs[i]/2), bhi=bx[i]+(i===1?bs[i]:bs[i]/2);
    return Math.min(ahi,bhi)-Math.max(alo,blo)>1e-6;
  });
}

/** Resolve the complete loadout atomically. A matching digest is necessary but
 * not sufficient for release; only an authenticated caller can establish the
 * loaded asset and a reviewed survey. This function grants no ownership. */
export function resolveEquipmentPlan(survey:EquipmentSurvey, active:{vehicleId:string;assetSha256:string},
  selections:readonly EquipmentSelection[]):EquipmentPlan {
  if(!survey || !active || survey.vehicleId!==active.vehicleId ||
     !validDigest(survey.assetSha256) || survey.assetSha256!==active.assetSha256 ||
     !roles.includes(survey.role)) return fail("unreviewed vehicle revision");
  if(!Array.isArray(survey.sockets) || !Array.isArray(selections) ||
     survey.sockets.length>32 || selections.length>32) return fail("invalid equipment inventory");
  const sockets=new Map<string,EquipmentSocket>();
  for(const socket of survey.sockets){
    if(!socket || typeof socket.id!=="string" || !socket.id || sockets.has(socket.id) ||
      !kinds.includes(socket.kind) || !validTuple(socket.origin) || !validTuple(socket.clear,true)) return fail("invalid socket survey");
    sockets.set(socket.id,socket);
  }
  const items:FittedEquipment[]=[], used=new Set<string>();
  for(const selection of selections){
    if(!selection || !own(selection.part))return fail("unknown equipment");
    const socket=sockets.get(selection.socket), part=fitPart(selection.part);
    if(!socket || socket.kind!==part.socket || !part.roles.includes(survey.role))return fail("incompatible equipment");
    if(used.has(socket.id))return fail("socket already occupied");
    if(part.size.some((n,i)=>n>socket.clear[i]+1e-6))return fail("insufficient clearance");
    // Each foot is .083 m wide. Do not fit to an unsupported roof.
    if(part.feet && (!Number.isFinite(socket.feet) || socket.feet!<.14 ||
      socket.feet!+.083/2>part.size[0]/2))return fail("unsupported roof feet");
    const item={part:selection.part,socket:{...socket,origin:[...socket.origin] as unknown as Vector3Tuple,clear:[...socket.clear] as unknown as Vector3Tuple}};
    if(items.some(existing=>overlaps(existing,item)))return fail("equipment volumes overlap");
    used.add(socket.id); items.push(item);
  }
  return {ok:true,items};
}
