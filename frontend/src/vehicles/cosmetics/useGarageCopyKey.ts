import { useSyncExternalStore } from "react";
import { garageCopyKey, subscribeGarageCopies } from "../../net/garageCopyContext";

// Subscribe to this model only. A switch with the same model and profile
// must invalidate the selected paint, even with the workshop still mounted.
export function useGarageCopyKey(id: string, key: string) {
  return useSyncExternalStore(subscribeGarageCopies, () => garageCopyKey(id, key));
}
