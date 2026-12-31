import {vehicleVariantUrl} from '../../vehicles/assetCatalog.ts';
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import {Suspense} from "react";
import {Mesh} from "three";
import {AssetBoundary} from "../../components/debugger/AssetBoundary";

function FlightDeck(){
  const {scene}=useAssetGLTF(vehicleVariantUrl('big-e','docked'));
  const source=scene.children[0] as Mesh;
  return <mesh geometry={source.geometry} material={source.material} dispose={null} receiveShadow/>;
}
export function BigEDocked({fallback=null}:{fallback?:React.ReactNode}){
  return <AssetBoundary fallback={fallback}><Suspense fallback={fallback}><FlightDeck/></Suspense></AssetBoundary>;
}
