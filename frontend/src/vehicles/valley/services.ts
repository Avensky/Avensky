// These are equipment choices for one owned SUV, never vehicle IDs or roles.
export const valleyServices = [
  {id:"animal", label:"Animal Control", unit:"AC 32", body:"#f2f5eb", band:"#08515a", accent:"#78e2bf", guard:false, bar:"amber"},
  {id:"park", label:"Park Police", unit:"PP 32", body:"#ded4ae", band:"#163f30", accent:"#ffcc65", guard:true, bar:"police"},
  {id:"parking", label:"Parking Enforcement", unit:"PE 32", body:"#e3ecf3", band:"#183965", accent:"#68caff", guard:false, bar:"amber"},
  {id:"fire", label:"Fire Marshal", unit:"FM 32", body:"#a31a23", band:"#460d1a", accent:"#ffc761", guard:true, bar:"fire"},
] as const;

export type ValleyService = typeof valleyServices[number];
export type ServiceBar = Exclude<ValleyService["bar"],"police">;

export const serviceBarColors = {
  amber:[0xff9f13,0xff9f13],
  fire:[0xff1428,0xeaf7ff],
  police:[0xff1428,0x146bff],
} as const;

export const valleyService = (id:unknown) => valleyServices.find(service=>service.id===id);
