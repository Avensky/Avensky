import { useCallback, useMemo } from "react";
import { Group, type Object3D } from "three";
import { useShallow } from "zustand/react/shallow";
import { useFleetPoseReader } from "../hooks/usePhysicsInterpolator";
import { snapshotEntity, useNetworkStore } from "../store/session/networkStore";
import { HubCharacter, type KayakPlayback } from "../game/hub/HubCharacter";
import { useHubStore } from "../game/hub/hubStore";
import { useHubAvatarLook } from "../game/hub/useHubAvatarLook";
import { useCommittedResource } from "../game/characters/useCommittedResource";
import { kayakSeat } from "./boatPropulsion";
import { prepareKayakPaddles } from "./kayakPaddleModel";

const noWalkingActor = () => undefined;

function SeatedPaddler({ id, hull, index, vehicle, paddle }: { id: string; hull: string; index: number; vehicle: string; paddle: Group }) {
  const { look, local } = useHubAvatarLook(id);
  const read = useFleetPoseReader();
  const playback = useMemo<KayakPlayback>(() => ({
    paddle,
    seat: index ? "bow" : "operator",
    occupants: () => read(hull)?.paddle_crew ? 2 : 1,
    stroke: () => {
      const pose = read(hull);
      if (!index) return pose?.paddle_stroke;
      const crew = pose?.paddle_crew;
      return crew?.[0] === id ? [crew[1], crew[2], crew[3]] : undefined;
    },
  }), [hull, id, index, paddle, read]);
  return <group position={kayakSeat(vehicle, index)} name={index ? "kayak-bow-seat" : "kayak-operator-seat"}>
    <primitive object={paddle} dispose={null}/>
    <HubCharacter actorId={id} look={look} allowLocalAssetFiles={local} readActor={noWalkingActor} kayak={playback}/>
  </group>;
}

export function KayakOccupants({ hull, vehicle, model }: { hull: string; vehicle: string; model: Object3D }) {
  const resources = useCommittedResource(useCallback(() => prepareKayakPaddles(model, vehicle), [model, vehicle]));
  // Occupancy changes mount actors. Phase changes are sampled by the frame loop.
  const onFoot = useHubStore(s => Boolean(s.actors[hull]));
  const [operator, guest] = useNetworkStore(useShallow(s => {
    const entity = snapshotEntity(s.snapshot, hull);
    const away = s.snapshot?.entities.some(e => e.paddle_crew?.[0] === hull);
    return [entity?.paddle_stroke && entity.driver && !away && !onFoot ? hull : undefined, entity?.paddle_crew?.[0]];
  }));
  return <>{[operator, guest].map((id, index) => {
    const paddle = resources?.paddles[index];
    return id && paddle ? <SeatedPaddler key={id} id={id} index={index} hull={hull} vehicle={vehicle} paddle={paddle}/> : null;
  })}</>;
}
