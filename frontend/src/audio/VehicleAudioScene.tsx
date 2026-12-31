import {useEffect} from 'react';
import {useThree} from '@react-three/fiber';
import {startVehicleAudioMixer} from './vehicleAudioMixer';

export {VEHICLE_AUDIO_INTERVAL_MS,VEHICLE_AUDIO_STALE_MS} from './vehicleAudioTiming';

/** Mount once in VehicleScene. A 20 Hz imperative mixer keeps audio off both
 * React's render path and the high-frequency snapshot subscription graph. */
export function VehicleAudioScene(){
  const camera=useThree(state=>state.camera);
  useEffect(()=>startVehicleAudioMixer(camera),[camera]);
  return null;
}
