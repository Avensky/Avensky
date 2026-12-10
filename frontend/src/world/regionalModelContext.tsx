import { createContext, useContext, useLayoutEffect } from "react";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument";
import type { RegionalModelResource } from "./regionalPreparedModels";

export type RegionalModelCommitments = Map<string, Map<symbol, RegionalModelResource>>;
export type RegionalModels = {
  resources: ReadonlyMap<string, RegionalModelResource>;
  committed: RegionalModelCommitments;
};
export const RegionalModelContext = createContext<RegionalModels | null>(null);

export function regionalModelsCommitted(resources: ReadonlyMap<string, RegionalModelResource>, committed: RegionalModelCommitments) {
  return [...resources].every(([id, resource]) => [...committed.get(id)?.values() ?? []].some(value => value === resource));
}

/** Take the renderer's lease at commit, separate from sector ownership. A
 * residency update can run before React removes the previous committed mesh. */
export function useRegionalModel(item: LayoutObject) {
  const context = useContext(RegionalModelContext), resource = context?.resources.get(item.id);
  useLayoutEffect(() => {
    if (!context || !resource) return;
    const release = resource.retain(), owner = Symbol();
    const owners = context.committed.get(item.id) ?? new Map<symbol, RegionalModelResource>();
    owners.set(owner, resource); context.committed.set(item.id, owners);
    return () => {
      owners.delete(owner);
      if (!owners.size && context.committed.get(item.id) === owners) context.committed.delete(item.id);
      release();
    };
  }, [context, resource, item.id]);
  if (context && !resource) throw Error("A regional model reached rendering without its prepared resource.");
  return resource;
}
