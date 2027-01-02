import {shelbyEleanor, shelbyPatrol, shelbyStock} from '../../vehicles/shelbyPreviews.ts';
import {chargerPatrol, workshopPreviews, viperPatrol} from '../../vehicles/workshopPreviews.ts';
import {municipalPreview} from '../../vehicles/municipalPreview.ts';
import {miataBaseId} from '../../vehicles/miataBase.ts';
import truckPreviews from "../../../scripts/staging-truck-previews.json" with { type: "json" };
import {ae86Edition} from '../../vehicles/ae86Installed.ts';
import {roadCatalog} from '../../vehicles/roadCatalog.ts';
import {assetAvailable,stagingAssetsEnabled} from '../../assets/runtimeAssets.ts';
import {workshopMetadata,type StagingTestVehicle} from '../../vehicles/stagingTestVehicles.ts';
import {indexTerms,type VehicleEntry} from '../alpha/vehicleDirectory.ts';

// The local importer never grants a network spawn. Hosted rows use availableFleet.
const catalog = roadCatalog.filter(row => !ae86Edition(row.id) && row.id !== miataBaseId);
const local=new Map<string,File>();
const listeners=new Set<()=>void>();
let revision=0;
export const subscribeFleetFiles=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};};
export const fleetRevision=()=>revision;
export const localFleetFile=(url:string)=>local.get(url);
export const allowFleetFiles=stagingAssetsEnabled && catalog.some(row=>!assetAvailable(row.url));

export function installedPreviews():VehicleEntry[]{
  if(!stagingAssetsEnabled)return [];
  // The garage lists released Palm pickups through availableGarageFleet.
  const previews = truckPreviews.filter(row => !workshopMetadata.has(row.id) && assetAvailable(row.url));
  const files = catalog.filter(row => !assetAvailable(row.url) && local.has(row.url));
  return [...previews, ...workshopPreviews, ...files].map(row=>{
    const {id,label:name,kind:type,url,dimensions}=row;
    const service=municipalPreview(id);
    const truck=type==='Van'||type==='Pickup'||type==='Truck';
    const shelby=id===shelbyStock || id===shelbyPatrol || id===shelbyEleanor;
    const group=service?'Service':id===chargerPatrol?'Sedans':shelby?'Muscle cars':type==='Motorcycle'?'Motorcycles':type==='SUV'?'Off-road':truck?'Utility':'Sports cars';
    const craft:StagingTestVehicle={id,label:name,url,dimensions,motion:'ground',wheels:[],
      fleetGroup:truck?'utility':'car',mass:0,maxSpeed:0,originY:0,clearance:0,frontAxle:0,rearAxle:0,
      frontTrack:0,rearTrack:0,wheelRadius:0,transform:undefined};
    const terms=indexTerms(name,group,type,id,'private workshop preview normalized',service ? 'utility '+service.search : '',
      shelby?'Mustang':'',id===shelbyEleanor?'fastback':'',
      id===chargerPatrol?'police city patrol sedan unit 015':id===viperPatrol?'police highway patrol SRT unit 013':id===shelbyPatrol?'police patrol':id===shelbyStock?'factory civilian stock':'',
      /bomex|versus/.test(id)?'racing gauges JZA80':'',type==='Motorcycle'?'bike':'');
    return {id,name,group,type,category:truck?'trucks':'cars',terms,craft,access:'preview'};
  });
}
export async function openFleetFiles(files:File[]){
  if(!allowFleetFiles)return 0;
  let accepted=0;
  // Read one file at a time. Never parse arbitrary GLTF or follow external URIs.
  for(const file of files){
    const row=catalog.find(v=>v.url.endsWith('/'+file.name)&&v.size===file.size);
    if(!row||assetAvailable(row.url))continue;
    const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    const hex=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
    if(hex!==row.sha256)continue;
    local.set(row.url,file);
    accepted++;
  }
  if(accepted){revision++;for(const f of listeners)f();}
  return accepted;
}
