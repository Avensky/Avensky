import { cityFreeDrive } from "./cityChart";
import { syncCityChart } from "./cityChartStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { liveDrivingMap, roadClosures } from "../../navigation/lanes/liveDrivingMap";
import { atServiceStop, nextServiceDestination } from "../../navigation/lanes/cityServiceRoutes";
import {updateFlightPractice} from "../../vehicles/flightPracticeSession";
import {updateSummitTrial} from "./summitTrialSession";
import {updateViaductLap} from "./viaductLapSession";
import {surveyPosition} from "./surveyedCells";
import {useWorldStore} from "../../store/world/worldStore";
import { useMotionView } from "../../store/session/networkViews";
import {useEffect} from 'react';
import {useUIStore} from '../../store/menus/uiStore';
import {useNetworkStore} from '../../store/session/networkStore';
import {useHudPanelsStore} from '../../store/hud/hudPanelsStore';

/** A layout preference is opened once for deployment and the real round start.
 * Later snapshots or closing a menu never undo the player's collapse choice. */
export function MinimapSessionLifecycle(){
 useEffect(()=>{
  const sync=()=>{
   const ui=useUIStore.getState(),network=useNetworkStore.getState(),me=network.getMe(),match=network.snapshot?.match_state;
   const deployed=ui.screen==='sandbox'&&!ui.isModeLoading&&network.connected&&me&&me.room_id===(network.room_id??me.room_id);
   const key=deployed&&match?.phase!=='ended'?`${network.playerId}:${me.room_id}:${match?.match_id??'practice'}:${match?.phase==='running'?'round':'world'}`:null;
   const map=useWorldStore.getState().map;
   updateViaductLap(key,map,network.snapshot,me);
   updateSummitTrial(key,map,network.snapshot,me);
   updateFlightPractice(network.connected,network.room_id,map,network.snapshot,me);
   const city = cityFreeDrive(map?.map_id, !!match);
   syncCityChart(city ? key : null, map, me?.position);
   surveyPosition(!city && deployed && map ? network.playerId+":"+me.room_id+":"+network.team+":"+map.map_id : null,map,me?.position);
   const gps = useNavigationStore.getState(), target = gps.destination;
   if (deployed && key && map && target?.serviceRouteId && !target.serviceComplete &&
       atServiceStop(target, me.position, me.speed)) {
     const graph = liveDrivingMap(map, roadClosures(map.authored_layout, network.snapshot), me.position[0], me.position[2]);
     const next = nextServiceDestination(graph, target);
     if (next) gps.setDestination(next);
   }
   useHudPanelsStore.getState().openMapForSession(key);
  };
  sync();const network=useMotionView.subscribe(sync),ui=useUIStore.subscribe(sync);
  return()=>{network();ui();};
 },[]);
 return null;
}
