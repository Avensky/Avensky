import { lazy, Suspense, useLayoutEffect, useState, type ComponentProps, type ReactNode } from "react";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { VEHICLE_MODEL_PATHS } from "../../vehicles/tools/vehicleModelPaths";
import { useCharacterPreviewStore } from "../characters/characterPreviewStore";
import { useBrzCabinStudio, useVehicleStudioStore } from "../heroes/vehicleStudioStore";
import { useGarageDrive } from "./garageDriveStore";
import { hasVehicleBrowseModel } from "./vehicleBrowsePolicy";
import { VehiclePreviewModel } from "./VehiclePreviewModel";
import { VehicleReferencePreview } from "./VehicleReferencePreview";

// Browsing should not add the fleet's loader and embedded traffic seed payload
// to Main's static module closure. A reference remains useful without this module.
const FleetVehiclePreview = lazy(() => import("./FleetVehiclePreview").then(module => ({ default: module.FleetVehiclePreview })));

// Suspend only the detailed request. The displayed car keeps its scene, paint,
// and driver placement until the replacement can mount synchronously from cache.
function WaitForDetailedVehicle({ path, onReady }: { path: string; onReady: (ready: true) => void }) {
  useAssetGLTF(path, "/draco/");
  useLayoutEffect(() => onReady(true), [onReady]);
  return null;
}

export function StagedVehiclePreviewModel({ browse, unavailable, ...props }: ComponentProps<typeof VehiclePreviewModel> & {
  browse: boolean;
  unavailable: ReactNode;
}) {
  const [detailed, setDetailed] = useState(!browse);
  useLayoutEffect(() => {
    if (detailed) return;
    // A lightweight exterior cannot expose the previously inspected car's
    // doors, cockpit, or rig actions while its own details are still loading.
    useVehicleStudioStore.getState().reset();
    useBrzCabinStudio.setState({ wipersReady: false });
    useGarageDrive.setState({ ready: false, hasDoor: false });
    useCharacterPreviewStore.setState({ cockpitAvailable: false, cockpitError: null, insideCar: false,
      brzDoorReady: false, brzDoorBusy: false, brzPassengerAvailable: false, brzPassenger: false,
      brzExitSupported: false, brzExitReady: false, brzExiting: false, brzEngineAvailable: false,
      brzHoodBusy: false, leanAvailable: false, mirrorAvailable: false });
  }, [detailed, props.model]);
  if (detailed) return <VehiclePreviewModel {...props} />;

  const reference = <VehicleReferencePreview {...props} />;
  return <>
    {hasVehicleBrowseModel(props.model) ? <AssetBoundary fallback={reference}>
      <Suspense fallback={reference}>
        <FleetVehiclePreview {...props} summon={false} />
      </Suspense>
    </AssetBoundary> : reference}
    {!browse && <AssetBoundary fallback={unavailable}>
      <Suspense fallback={null}>
        <WaitForDetailedVehicle path={VEHICLE_MODEL_PATHS[props.model]} onReady={setDetailed} />
      </Suspense>
    </AssetBoundary>}
  </>;
}
