import pins from "../../scripts/staging-miata-base.json" with {type:"json"};

export const miataBaseId = "review-miata-mx5-base";
export const miataModifiedId = "review-miata-mx5-mx5";
export const isMiata = (id:string) => id === miataBaseId || id === miataModifiedId;
// The underlying geometry, lamp signatures and mirror fit are unchanged.
// Never alias saved vehicle IDs or grant a network spawn through this helper.
export const miataFitId = (id:string) => id === miataBaseId ? miataModifiedId : id;
const base = pins.find(row=>row.id===miataBaseId)!;
export const miataBasePreview = () => ({...base,id:miataBaseId,label:"Mazda MX-5 Miata · Base",kind:"Car",make:"Mazda",dimensions:base.dimensions!});
export const miataBaseReady = (available:(url:string)=>boolean) => pins.length===2 && pins.every(row=>available(row.url));
