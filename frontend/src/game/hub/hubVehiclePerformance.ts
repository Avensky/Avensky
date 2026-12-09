import { Group, MathUtils, Quaternion, Vector3, type Object3D } from "three";
import { CLOSE_DRIVER_DOOR, CLOSE_PASSENGER_DOOR, preparePanelOpening } from "../characters/garageInteractions";
import { prepareGarageCockpit, type CockpitPlayback } from "../preview/garageCockpit";
import { BRZ_ENTRY_SECONDS, BRZ_EXIT_SECONDS, sampleBrzEntry, sampleBrzExit } from "../preview/garageDriveMotion";
import { GARAGE_STATIONS } from "../preview/garageStations";
import type { HubActor } from "./hubStore";
import type { HubVehicleRig } from "./hubVehicleRig";
import type { HubVehicleTransition } from "./hubTransitionStore";

export const HUB_ENTRY_APPROACH_SECONDS = .65;
export const HUB_EXIT_SECONDS = BRZ_EXIT_SECONDS + 1.8 + .25;
export const HUB_ENTER_SECONDS = HUB_ENTRY_APPROACH_SECONDS + BRZ_ENTRY_SECONDS + .20;
const up = new Vector3(0, 1, 0);

/** Visual pose only. The parent actor and parked car's physics transform stay
 * owned by server snapshots. All contact points live on the real door rig. */
export function createHubVehiclePerformance(root: Object3D, rig: HubVehicleRig, transition: HubVehicleTransition,
  actor: HubActor, motion: { reset(): void; update(delta: number, actor: HubActor): void }) {
  const parent = root.parent;
  const door = rig.door(transition.side);
  const source = GARAGE_STATIONS[transition.vehicle];
  if (!parent || !door || source.kind !== "wheel") return;
  motion.reset();
  const rest = { position: root.position.clone(), rotation: root.quaternion.clone(), scale: root.scale.clone() };
  const stance = new Vector3(...transition.stance), start = new Vector3(...actor.feet);
  const point = new Vector3(), rotation = new Quaternion(), inverse = new Quaternion(), correction = new Vector3();
  const dummyMotion = new Group();
  // Entry/exit never presses pedals, turns a steering wheel or starts audio.
  const station = { ...source, drivingSet: undefined, steeringParts: undefined };
  const passenger = transition.side < 0 ? new Vector3(-Math.abs(source.seat[0]), source.seat[1], source.seat[2]) : undefined;
  let cockpit: CockpitPlayback | null | undefined;
  let closer: ReturnType<typeof preparePanelOpening>;
  let disposed = false;
  let sampledAt = -1;
  const restore = () => {
    closer?.stop(); cockpit?.stop(); closer = undefined; cockpit = undefined;
    door.angle = door.closed; door.pivot.rotation[door.axis] = door.closed;
    door.releaseLever?.place(0);
    root.position.copy(rest.position); root.quaternion.copy(rest.rotation); root.scale.copy(rest.scale);
    motion.reset();
  };
  const stand = (at: Vector3, yaw: number) => {
    parent.updateWorldMatrix(true, false);
    root.position.copy(parent.worldToLocal(point.copy(at))).add(rest.position);
    parent.getWorldQuaternion(inverse).invert();
    root.quaternion.copy(inverse).multiply(rotation.setFromAxisAngle(up, yaw)).multiply(rest.rotation);
    root.scale.copy(rest.scale);
    root.updateWorldMatrix(true, true);
  };
  const prepare = () => {
    if (cockpit || closer) return;
    motion.reset();
    stand(stance, transition.yaw);
    door.angle = door.closed; door.pivot.rotation[door.axis] = door.closed;
    rig.root.updateWorldMatrix(true, true);
    cockpit = prepareGarageCockpit(rig.root, [], door, station, passenger,
      transition.vehicle === "brz" && transition.side === 1 ? "brz-driver" : undefined)(root, dummyMotion, true);
  };
  const acrossCabin = (amount: number) => {
    if (!passenger || amount <= 0) return;
    // A blocked driver-side exit crosses to the opposite front seat while the
    // door is closed. Entry returns to the driver's seat after the far door
    // closes, avoiding a visible driver/passenger-seat teleport at handoff.
    correction.set(source.seat[0] - passenger.x, 0, 0).multiplyScalar(amount);
    rig.root.getWorldQuaternion(rotation);
    correction.applyQuaternion(rotation);
    parent.getWorldQuaternion(inverse).invert();
    correction.applyQuaternion(inverse);
    root.position.add(correction);
  };
  return {
    transition,
    sample(seconds: number, delta: number) {
      if (disposed) return;
      const elapsed = Math.max(0, seconds);
      if (elapsed < sampledAt - .001) restore();
      sampledAt = elapsed;
      if (transition.kind === "enter" && elapsed < HUB_ENTRY_APPROACH_SECONDS) {
        const alpha = MathUtils.smoothstep(elapsed, 0, HUB_ENTRY_APPROACH_SECONDS);
        const at = start.clone().lerp(stance, alpha);
        const distance = start.distanceTo(stance);
        const heading = distance > .08 ? Math.atan2(stance.x - start.x, stance.z - start.z) : actor.yaw;
        const turn = MathUtils.smoothstep(elapsed, .36, HUB_ENTRY_APPROACH_SECONDS);
        const yaw = heading + Math.atan2(Math.sin(transition.yaw - heading), Math.cos(transition.yaw - heading)) * turn;
        motion.update(delta, { ...actor, feet: at.toArray(), yaw, speed: distance / HUB_ENTRY_APPROACH_SECONDS, grounded: true });
        stand(at, yaw);
        return;
      }
      prepare();
      if (!cockpit && !closer) return;
      if (transition.kind === "enter") {
        const entry = Math.min(BRZ_ENTRY_SECONDS, elapsed - HUB_ENTRY_APPROACH_SECONDS);
        cockpit?.sample(null, 0, sampleBrzEntry(entry));
        acrossCabin(MathUtils.smoothstep(entry, 4.55, BRZ_ENTRY_SECONDS));
      } else if (elapsed <= BRZ_EXIT_SECONDS) {
        cockpit?.sample(null, 0, undefined, sampleBrzExit(elapsed));
        acrossCabin(1 - MathUtils.smoothstep(elapsed, .01, .38));
      } else {
        if (!closer) {
          cockpit?.sample(null, 0, undefined, sampleBrzExit(BRZ_EXIT_SECONDS));
          cockpit?.stop(); cockpit = undefined;
          motion.reset(); stand(stance, transition.yaw);
          door.angle = door.open; door.pivot.rotation[door.axis] = door.open;
          rig.root.updateWorldMatrix(true, true);
          const grip = rig.closingGrip(transition.side) ?? door.handle;
          const target = grip?.getWorldPosition(new Vector3());
          const distance = (side: "l" | "r") => target && root.getObjectByName(`upperarm_${side}`)?.getWorldPosition(new Vector3()).distanceTo(target) || Infinity;
          const hand = distance("l") < distance("r") ? "l" : "r";
          closer = preparePanelOpening(root, door, false, true, undefined,
            transition.side > 0 ? CLOSE_DRIVER_DOOR : CLOSE_PASSENGER_DOOR,
            { grip, hand, lean: .16, maxCrouch: .08,
              brzDriverClose: transition.vehicle === "brz" && transition.side === 1 });
        }
        closer?.sample(Math.min(1.8, elapsed - BRZ_EXIT_SECONDS));
      }
      root.updateWorldMatrix(true, true);
    },
    stop() {
      if (disposed) return;
      disposed = true;
      restore();
    },
  };
}
