import { drivingTransfer } from "../assets/fleetTransfer.ts";
import { TransferModel, clearTransfer } from "./TransferModel.tsx";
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
  const url = drivingModelUrl(vehicle);
  const original = <LoadedModel url={vehicle.url}>{children}</LoadedModel>;
  const transfer = drivingTransfer(vehicle, url);

  // An unresolved request suspends in VehicleRoster. Only an error mounts
  // the original. Its own failure still reaches the roster's outer boundary.
  const model = url === vehicle.url ? original : <AssetBoundary resetKey={url} fallback={original} onError={() => useAssetGLTF.clear(url)}>
    <LoadedModel url={url}>{children}</LoadedModel>
  </AssetBoundary>;
  if (!transfer) return model;
  return <AssetBoundary resetKey={transfer.pin.url} fallback={model} onError={() => clearTransfer(transfer)}>
    <TransferModel spec={transfer}>{children}</TransferModel>
  </AssetBoundary>;
}

