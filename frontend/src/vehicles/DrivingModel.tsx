import { model3Upgrade } from "./model3Upgrade.ts";
import { drivingTransfer } from "../assets/fleetTransfer.ts";
import { TransferModel } from "./TransferModel.tsx";
import type { ReactNode } from "react";
import type { Group } from "three";
import { drivingModelUrl } from "./drivingModelUrl.ts";
import { useAssetGLTF } from "../assets/useAssetGLTF";
import { AssetBoundary } from "../components/debugger/AssetBoundary";
import type { StagingTestVehicle } from "./stagingTestVehicles";

type Vehicle = Pick<StagingTestVehicle, "id" | "url">;
type Display = (scene: Group) => ReactNode;

function LoadedModel({ url, children }: { url: string; children: Display }) {
  const { scene } = useAssetGLTF(url, "/draco/");
  return children(scene);
}

export function DrivingModel({ vehicle, children }: { vehicle: Vehicle; children: Display }) {
  const upgrade = model3Upgrade(vehicle);
  const original = <DriveAsset vehicle={vehicle}>{children}</DriveAsset>;
  if (!upgrade) return original;
  // Try the packed donor, then its full release. If neither loads, the
  // original still has its independent packed / full fallback chain.
  return <AssetBoundary resetKey={upgrade.url} fallback={original} onError={() => useAssetGLTF.clear(upgrade.url)}>
    <DriveAsset vehicle={upgrade}>{children}</DriveAsset>
  </AssetBoundary>;
}

function DriveAsset({ vehicle, children }: { vehicle: Vehicle; children: Display }) {
  const url = drivingModelUrl(vehicle);
  const original = <LoadedModel url={vehicle.url}>{children}</LoadedModel>;
  const transfer = drivingTransfer(vehicle, url);

  // An unresolved request suspends in VehicleRoster. Only an error mounts
  // the original. Its own failure still reaches the roster's outer boundary.
  const model = url === vehicle.url ? original : <AssetBoundary resetKey={url} fallback={original} onError={() => useAssetGLTF.clear(url)}>
    <LoadedModel url={url}>{children}</LoadedModel>
  </AssetBoundary>;
  if (!transfer) return model;
  return <AssetBoundary resetKey={transfer.pin.url} fallback={model} onError={() => TransferModel.clear(transfer)}>
    <TransferModel spec={transfer}>{children}</TransferModel>
  </AssetBoundary>;
}

