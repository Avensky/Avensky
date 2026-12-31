import type {LayoutObject, V3} from '../document/layoutDocument.ts';
import {newModel} from '../models/modelCatalog.ts';
import {shoppingMallAssets, shoppingMallDescriptor} from '../models/shoppingMallCatalog.ts';

type Landmark = {id:string; position:number[]; footprint:number[]; height:number};

/** Place the registered private prefab; commercial meshes remain in asset storage. */
export function southBayDestinationObjects(landmarks:readonly Landmark[]):LayoutObject[] {
  const site=landmarks.find(landmark=>landmark.id==='plaza-bonita');
  const mall=shoppingMallAssets[0];
  if(!site || !shoppingMallDescriptor.ready || !mall) throw Error('The reviewed Plaza Bonita site or registered mall is unavailable');
  if(Math.abs(mall.size[0]-site.footprint[0])>.001 || Math.abs(mall.size[2]-site.footprint[1])>.001
    || Math.abs(mall.size[1]-site.height)>.001) throw Error('Review the changed Plaza Bonita mall envelope');
  return [{id:'south-bay-plaza-bonita-mall',name:'Plaza Bonita Mall',piece:'prefab-'+mall.id,
    position:[...site.position] as V3,size:[...mall.size] as V3,yaw:0,color:'#c9c4b7',
    solid:true,locked:false,parts:[],model:newModel(mall)}];
}

// The public mall descriptor omits its private floor/wall/roof triangles.
// Reserve their actual three mesh owners when checking the installed budget.
export const SOUTH_BAY_PRIVATE_MALL_SHAPES = 3;
