import { createContext } from "react";
import type { DeviceMode } from "./garageDeviceMotion";

export type DeviceCue = { mode: DeviceMode; activity?: string; onPresented?: () => void; onDone?: () => void };
export const GarageDeviceCue = createContext<DeviceCue | null>(null);
