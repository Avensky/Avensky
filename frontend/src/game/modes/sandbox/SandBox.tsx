import { VehicleScene } from "../../../vehicles/VehicleScene";
import { NpcRideShareWorld } from "../../../vehicles/drivers/NpcRideShareWorld";
import { CityScene } from "../../../world";
import { HubAvatars } from "../../hub/HubAvatars";
import { useHubStore } from "../../hub/hubStore";
import { HubQuestWorld } from "../../hub/HubQuestWorld";
import { HubUriWorld } from "../../hub/HubUriWorld";

export function Sandbox() {
  const hub = useHubStore(s => s.world !== null);
  return (
    <>
      <VehicleScene />
      <NpcRideShareWorld />
      <CityScene />
      {hub && <HubAvatars />}
      {hub && <HubQuestWorld />}
      {hub && <HubUriWorld />}
    </>
  );
}
