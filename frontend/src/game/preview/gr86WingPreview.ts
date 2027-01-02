import { useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import { create } from "zustand";
import type { Group } from "three";
import { assetAvailable } from "../../assets/runtimeAssets";
import { roadMetadata } from "../../vehicles/stagingTestVehicles";
import { disposeVehicleAsset } from "./disposeVehicleAsset";
import { loadTrialPreview } from "./loadTrialPreview";
import { findGr86Wing, gr86WingPins, isGr86WingId, mountGr86Wing, otherGr86Wing, type Gr86WingChoice, type Gr86WingId } from "../../vehicles/tools/gr86Wing";

type Status = "ready" | "loading" | "applied" | "failed" | "unavailable";
type Preview = { id: Gr86WingId; choice: Gr86WingChoice; status: Status };
export const useGr86WingPreview = create<{ preview: Preview | null }>(() => ({ preview: null }));

export function gr86WingSource(id: string) {
  if (!isGr86WingId(id)) return;
  const row = roadMetadata.get(id);
  // No guessing paths or using another model revision.
  if (!row || row.sha256 !== gr86WingPins[id] || !assetAvailable(row.url)) return;
  return row;
}

export function chooseGr86Wing(id: Gr86WingId, choice: Gr86WingChoice) {
  const { preview } = useGr86WingPreview.getState();
  if (preview?.id !== id || preview.status === "unavailable") return;
  if (choice === "factory" && preview.status === "failed") {
    useGr86WingPreview.setState({ preview: { id, choice, status: "ready" } });
    return;
  }
  if (preview.choice === choice ||
      (choice !== "factory" && choice !== "removed" && choice !== otherGr86Wing(id))) return;
  useGr86WingPreview.setState({ preview: { id, choice, status: "loading" } });
}

// Local inspection only: leaving this model or closing the workshop returns
// the authored assembly. No saved loadout, native road part or account change.
export function useGr86WingMount(root: Group, id: string, active: boolean) {
  const invalidate = useThree(s => s.invalidate);
  const choice = useGr86WingPreview(s => s.preview?.id === id ? s.preview.choice : "factory");
  useLayoutEffect(() => {
    if (!active || !isGr86WingId(id)) return;
    const ready = !!gr86WingSource(id) && !!findGr86Wing(root, id);
    useGr86WingPreview.setState({ preview: { id, choice: "factory", status: ready ? "ready" : "unavailable" } });
    return () => {
      if (useGr86WingPreview.getState().preview?.id === id)
        useGr86WingPreview.setState({ preview: null });
    };
  }, [root, id, active]);
  useLayoutEffect(() => {
    if (!active || !isGr86WingId(id)) return;
    const current = useGr86WingPreview.getState().preview;
    if (current?.id !== id || current.choice !== choice || current.status === "unavailable") return;
    const controller = new AbortController();
    let release: (() => void) | undefined;
    let owned: Group | undefined;
    const status = (next: Status) => {
      const preview = useGr86WingPreview.getState().preview;
      if (controller.signal.aborted || preview?.id !== id || preview.choice !== choice) return;
      // A failed donor does not invalidate the verified host. Restoring the
      // original choice also frees the donor and lets the same card retry.
      useGr86WingPreview.setState({ preview: { id, choice: next === "failed" ? "factory" : choice, status: next } });
    };
    if (choice === "factory") {
      if (current.status === "loading") status("ready");
    } else if (choice === "removed") {
      release = mountGr86Wing(root,id,choice);
      status(release ? "applied" : "unavailable");
    } else if (choice === otherGr86Wing(id)) {
      const row = gr86WingSource(choice);
      if (!row) status("failed");
      else {
        status("loading");
        void loadTrialPreview(row.url, controller.signal, gr86WingPins[choice]).then(donor => {
          if (controller.signal.aborted) { disposeVehicleAsset(donor); return; }
          owned = donor;
          release = mountGr86Wing(root,id,choice,donor);
          status(release ? "applied" : "failed");
          invalidate();
        }, () => status("failed"));
      }
    }
    invalidate();
    return () => {
      controller.abort();
      release?.();
      if (owned) disposeVehicleAsset(owned);
      invalidate();
    };
  }, [root,id,active,choice,invalidate]);
  return active ? choice : "factory";
}
