import { createRoot } from 'react-dom/client';
import { useEffect } from 'react';
import { GameController } from '../../src/controls/GameController';
import { CombatNotices } from '../../src/combat/CombatNotices';
import Steering from '../../src/ui/Steering';
import Pedals from '../../src/ui/Pedals';
import { VehicleStatusPage } from '../../src/ui/Cockpit/panels/VehicleStatusPage';
import { useNetworkStore } from '../../src/store/session/networkStore';
import { useWorldStore } from '../../src/store/world/worldStore';
import { useUIStore } from '../../src/store/menus/uiStore';
import { useInputStore } from '../../src/store/input/inputStore';
import { updateVehicleTelemetry } from '../../src/store/telemetry/vehicleTelemetryStore';
import { ResourceFlags } from '../../src/store/telemetry/resourceMasks';
import { encodePackedInput } from '../../src/net/packedInput';

const entity = { id:'driver', kind:'car', room_id:12, vehicle_id:'sierra',
  position:[0,1,0], rotation:[0,0,0,1], vehicle_mask:0, telemetry_mask:127,
  cockpit_mask:2 << 7, resource_mask:0 };
let tick = 0;
const frame = () => {
  useNetworkStore.getState().setSnapshot({tick:++tick, entities:[{...entity}]},performance.now());
  updateVehicleTelemetry();
};
useNetworkStore.setState({connected:true,playerId:'driver',room_id:12});
useWorldStore.setState({map:{map_id:'harbor_loop',combat_allowed:false,combat_world_id:12}});
useUIStore.setState({screen:'sandbox',overlay:null,isModeLoading:false});
frame();
function Fixture() {
  useEffect(() => {
    window.towingAudit = {
      // Drive the production owner-snapshot path. The test controls server state.
      snapshot({binding = false, hot = false, frame:sample, thermal}) {
        if (sample) {
          entity.position = sample.slice(2,5);
          entity.rotation = sample.slice(5,9);
          entity.speed = sample[9];
          binding = sample[11];
        }
        if (thermal) {
          entity.position = thermal.position;
          entity.rotation = thermal.rotation;
          entity.speed = thermal.speed;
          hot = thermal.hot;
        }
        entity.resource_mask = (binding ? ResourceFlags.DRIVELINE_BIND : 0) |
          (hot ? ResourceFlags.BRAKES_HOT : 0);
        frame();
      },
      packet() {
        const wire = new DataView(encodePackedInput(useInputStore.getState().input));
        return [12,16,20,24].map(offset => wire.getFloat32(offset,true));
      },
    };
    const timer = setInterval(frame,100);
    return () => clearInterval(timer);
  },[]);
  return <><GameController/><main className="driving-hud"><section className="audit-controls">
    <Steering showStalks={false}/><Pedals/>
  </section><VehicleStatusPage/><CombatNotices/></main></>;
}
createRoot(document.querySelector('#root')).render(<Fixture/>);
