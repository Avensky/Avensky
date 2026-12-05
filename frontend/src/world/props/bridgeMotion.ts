import type {PhysicsSnapshot} from '../../store/session/networkStore';
const raised=70*Math.PI/180;
export function bridgeAngle(tick:number,motion?:PhysicsSnapshot['drawbridge']) {
  if(!motion){
    const wave=Math.max(0,Math.sin(2*Math.PI*(tick%1200)/1200));
    return wave*wave*raised;
  }
  const travel=Math.max(0,tick-motion.start_tick)*raised/240;
  return motion.start_angle+Math.max(-travel,Math.min(travel,motion.target_angle-motion.start_angle));
}

// Advertise a closure as soon as the command arrives. Stay red throughout
// the downhill stroke, even though target_angle is already zero.
export function bridgeStop(angle:number,motion?:PhysicsSnapshot['drawbridge']){
  return Boolean(motion?.broken || motion?.target_angle || angle>1e-6);
}
