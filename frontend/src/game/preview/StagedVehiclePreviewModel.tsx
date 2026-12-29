import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ComponentProps, type ReactNode } from "react";
import { assetAvailable } from "../../assets/runtimeAssets";
import { vehicleAssetDefinition } from "../../vehicles/assetCatalog";
import { publishVehicleBrowsePreview, useVehicleBrowsePreview } from "./vehicleBrowsePreviewStore";
import { usePreviewPaint } from "./usePreviewPaint";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { useCharacterPreviewStore } from "../characters/characterPreviewStore";
import { useBrzCabinStudio, useVehicleStudioStore } from "../heroes/vehicleStudioStore";
import { useGarageDrive } from "./garageDriveStore";
import { hasVehicleBrowseModel, isParkedDetail, forgetParkedDetail } from "./vehicleBrowsePolicy";
import { VehiclePreviewModel } from "./VehiclePreviewModel";
import { VehicleReferencePreview } from "./VehicleReferencePreview";

// Browsing should not add the fleet's loader and embedded traffic seed payload
// to Main's static module closure. A reference remains useful without this module.
const FleetVehiclePreview = lazy(() => import("./FleetVehiclePreview").then(module => ({ default: module.FleetVehiclePreview })));

// Keep immediate revisits warm, without pinning a full GLB for every car visited.
// Clear only the loader reference. The parked car or world may still own GPU resources.
const recentDetails = new Set<string>();
function rememberDetail(path: string) {
  recentDetails.delete(path);
  recentDetails.add(path);
  if (recentDetails.size > 2) {
    const eldest = recentDetails.values().next().value!;
    recentDetails.delete(eldest);
    forgetParkedDetail(eldest);
    useAssetGLTF.clear(eldest);
  }
}

// Suspend only the detailed request. The displayed car keeps its scene, paint,
// and driver placement until the replacement can mount synchronously from cache.
function WaitForDetailedVehicle({ path, onReady }: { path: string; onReady: (ready: true) => void }) {
  useAssetGLTF(path, "/draco/");
  useLayoutEffect(() => {
    rememberDetail(path);
    useVehicleBrowsePreview.setState({ detailFailure: null });
    onReady(true);
  }, [path, onReady]);
  return null;
}

// Some large craft only have a medium exterior. It can be inspected on the
// same turntable while the detailed rig is still on its way.
function ReducedExterior(props: ComponentProps<typeof VehiclePreviewModel>) {
  const painted = usePreviewPaint();
  useLayoutEffect(() => {
    if (painted && props.active !== false) return publishVehicleBrowsePreview(props.model);
  }, [painted, props.model, props.active]);
  return <VehiclePreviewModel {...props} />;
}

export function StagedVehiclePreviewModel({ browse, unavailable, ...props }: ComponentProps<typeof VehiclePreviewModel> & {
  browse: boolean;
  unavailable: ReactNode;
}) {
  const { model, lods } = vehicleAssetDefinition(props.model);
  const [detailed, setDetailed] = useState(() => !browse ||
    (props.garageCameraAnchors === true && props.active !== false && isParkedDetail(model)));
  const [settled, setSettled] = useState(false);
  useLayoutEffect(() => {
    if (detailed && isParkedDetail(model)) rememberDetail(model);
  }, [detailed, model]);
  const police = props.model === "enforcer" || props.model === "interceptor";
  const exterior = hasVehicleBrowseModel(props.model) && lods.near && assetAvailable(lods.near);
  const medium = !exterior && !(police && assetAvailable(model)) && lods.medium && assetAvailable(lods.medium) ? lods.medium : null;
  const cabin=exterior && props.model!=="tank" && props.garageCameraAnchors;
  useEffect(() => {
    // Rapid navigation stays on the lightweight model. Promote just the
    // settled garage selection, retaining its exterior until decoding ends.
    if ((exterior && !police && !cabin) || detailed || !browse || props.active === false) return;
    const timer = window.setTimeout(() => setSettled(true), police ? 480 : cabin ? 950 : 320);
    return () => window.clearTimeout(timer);
  }, [cabin, exterior, detailed, browse, props.model, police, props.active]);
  useLayoutEffect(() => {
    useVehicleBrowsePreview.setState({ detailFailure: null });
  }, [props.model]);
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
  if (detailed && (police || cabin)) return <ReducedExterior {...props} />;
  if (detailed) return <VehiclePreviewModel {...props} />;

  const reference = <VehicleReferencePreview {...props} />;
  const requestFull = !browse || (settled && !medium && assetAvailable(model));
  return <>
    {exterior ? <AssetBoundary fallback={reference}>
      <Suspense fallback={reference}>
        <FleetVehiclePreview {...props} summon={false} />
      </Suspense>
    </AssetBoundary> : medium && settled ? (
      <AssetBoundary fallback={reference}>
        <Suspense fallback={reference}>
          <ReducedExterior {...props} showroomPath={medium} summon={false} />
        </Suspense>
      </AssetBoundary>
    ) : reference}
    {requestFull && <AssetBoundary fallback={unavailable} onError={() => {
      useVehicleBrowsePreview.setState({ detailFailure: props.model });
      forgetParkedDetail(model);
      if (assetAvailable(model)) useAssetGLTF.clear(model);
    }}>
      <Suspense fallback={null}>
        <WaitForDetailedVehicle path={model} onReady={setDetailed} />
      </Suspense>
    </AssetBoundary>}
  </>;
}
