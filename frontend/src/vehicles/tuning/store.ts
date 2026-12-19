import { validTune, zero, type Tune } from "./geometry.ts";
const key = (vehicle: string) => "avensky.tuning.v1." + vehicle;
const saved = new Map<string, Tune>();
let preview: { vehicle: string; value: Tune } | null = null;
const observers = new Set<() => void>();
function notify() {
  observers.forEach((fn) => fn());
}
export function observeTune(fn: () => void) {
  observers.add(fn);
  return () => {
    observers.delete(fn);
  };
}
export function savedTune(vehicle: string) {
  if (!saved.has(vehicle)) {
    let value: unknown;
    try {
      value = JSON.parse(localStorage.getItem(key(vehicle)) ?? "null");
    } catch {
      /* Local cache only. */
    }
    saved.set(vehicle, validTune(value) ? value : zero);
  }
  return saved.get(vehicle)!;
}
export function currentTune(vehicle: string) {
  return preview?.vehicle === vehicle ? preview.value : savedTune(vehicle);
}
export function previewTune(vehicle: string, value: Tune) {
  if (!validTune(value)) throw Error("Invalid tuning preview");
  const token = { vehicle, value };
  preview = token;
  notify();
  return () => {
    if (preview === token) {
      preview = null;
      notify();
    }
  };
}
export function commitTune(vehicle: string, value: Tune) {
  if (!validTune(value)) throw Error("Invalid tuning values");
  saved.set(vehicle, value);
  let persisted = true;
  try {
    localStorage.setItem(key(vehicle), JSON.stringify(value));
  } catch {
    persisted = false;
  }
  notify();
  return persisted;
}
let pulse = 0,
  subject = "";
export function bump(vehicle: string) {
  subject = vehicle;
  pulse++;
  notify();
}
export function pulseFor(vehicle: string) {
  return subject === vehicle ? pulse : 0;
}
