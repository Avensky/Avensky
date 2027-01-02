import { useEffect } from "react";
import type { Object3D } from "three";
import { createStore, useStore } from "zustand";
import { disposeVehicleAsset } from "../../game/preview/disposeVehicleAsset.ts";
import { needsCrewEquipment } from "./crewEquipment.ts";
import type { PickupPatrol } from "./pickupPatrol.ts";

type Pack = { scene?: Object3D; failed: boolean };

// A single verified, immutable donor serves the garage, parked copies and driver.
// Keep it after a successful decode. Only the mounted hardware owns animated lenses.
export function createCrewLoader(load?: (signal: AbortSignal) => Promise<Object3D>) {
  const store = createStore<Pack>(() => ({failed: !load}));
  let users = 0;
  let active: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;

  async function request(last: boolean) {
    if (!load) return;
    const controller = new AbortController();
    active = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const scene = await load(controller.signal);
      if (active !== controller || controller.signal.aborted) {
        disposeVehicleAsset(scene);
        controller.signal.throwIfAborted();
        return;
      }
      store.setState({scene, failed: false});
    } catch {
      if (active !== controller || !users) return;
      if (last) store.setState({failed: true});
      else retry = setTimeout(() => {
        retry = undefined;
        void request(true);
      }, 750);
    } finally {
      clearTimeout(timeout);
      if (active === controller) active = undefined;
    }
  }

  function retain() {
    users++;
    if (load && !active && !retry && !store.getState().scene) {
      store.setState({failed: false});
      void request(false);
    }
    return () => {
      users--;
      // A part change or Strict Mode remount may immediately reuse this request.
      queueMicrotask(() => {
        if (users) return;
        clearTimeout(retry);
        retry = undefined;
        active?.abort();
        active = undefined;
      });
    };
  }
  return {store, retain};
}

// A roster card only observes the pack. Only a 3D consumer requests it.
export function useCrewEquipment(loader: ReturnType<typeof createCrewLoader>, id: string,
    parts: PickupPatrol | undefined, portraitKey: string, mountedCopy?: string) {
  const slots = needsCrewEquipment(id, parts)
    ? Number(!!parts?.policeGuard) + 2 * Number(!!parts?.policeLightbar) : 0;
  const pack = useStore(loader.store, state => slots ? state : undefined);
  useEffect(() => {
    if (slots && mountedCopy !== undefined) return loader.retain();
  }, [slots, mountedCopy, loader]);
  // Do not save a temporary empty bracket as a finished truck. On a failed
  // download, the visible truck gets its own key until the pack recovers.
  const pending = pack && !pack.failed && !pack.scene;
  const key = pack?.failed ? portraitKey + "|crew-unavailable" :
    pending && mountedCopy !== undefined ? "" : portraitKey;
  return {scene: pack?.scene, key};
}
