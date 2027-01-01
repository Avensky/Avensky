// Initial snapshot for offline previews only. The live list comes from the
// validated, generated /world-builder/catalog.json manifest at runtime.
import { create } from "zustand";
import { stagingPortalRequest } from "../../net/stagingTab";
import { useSocialStore } from "../social/socialStore";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { timesSquareModel } from "../../worldBuilder/props/timesSquareSource";
import maps from "./generated/maps.json";
import {installedMapDefinitions,visibleMapDefinitions,reuseMapDefinitions,type MapDefinition} from "./worldCatalogCore";
export type {MapDefinition} from "./worldCatalogCore";
const timesSquareAvailable = stagingAssetsEnabled && assetAvailable(timesSquareModel.url);
export const mapCatalog: MapDefinition[] = visibleMapDefinitions(maps, null, timesSquareAvailable);

type WorldCatalogState = {
  installed: MapDefinition[];
  maps: MapDefinition[];
  ready: boolean;
  status: string;
};
const serverMaps = () => useSocialStore.getState().view?.maps ?? null;
const available = (installed: MapDefinition[]) => visibleMapDefinitions(installed,serverMaps(),timesSquareAvailable);
export const useWorldCatalog = create<WorldCatalogState>(() => ({
  installed: [], maps: [], ready: false, status: "Discovering installed worlds…",
}));

// The Rust social server also scans its installed map files. Once connected,
// expose only worlds that both the frontend and the active server can load.
useSocialStore.subscribe((state, previous) => {
  if(state.view?.maps === previous.view?.maps) return;
  useWorldCatalog.setState(current => {
    const maps=reuseMapDefinitions(current.maps,available(current.installed));
    return maps===current.maps?current:{maps};
  });
});

let refreshPending: Promise<void> | null = null;
export function refreshInstalledWorlds(): Promise<void> {
  if(refreshPending) return refreshPending;
  refreshPending=(async()=>{
    try {
      const request=stagingPortalRequest(`/world-builder/catalog.json?t=${Date.now()}`);
      const response=await fetch(request.path,{cache:"no-store",headers:request.headers,redirect:"error"});
      if(!response.ok)throw Error(`World catalog unavailable (${response.status})`);
      const installed=installedMapDefinitions(await response.json());
      useWorldCatalog.setState(current=>{
        const stableInstalled=reuseMapDefinitions(current.installed,installed);
        const maps=reuseMapDefinitions(current.maps,available(stableInstalled));
        return {installed:stableInstalled,maps,ready:true,
          status:maps.length?`${maps.length} available world(s)`:`No available worlds found`};
      });
    }catch(error){
      useWorldCatalog.setState({installed:[],maps:[],ready:true,
        status:error instanceof Error?error.message:"Could not discover installed worlds"});
    }
  })().finally(()=>{refreshPending=null;});
  return refreshPending;
}
