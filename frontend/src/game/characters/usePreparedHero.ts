import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CharacterLook } from "./characterCatalog";
import type { prepareVillager } from "./villagerModel";
import type { WardrobePreview } from "./wardrobePreviewAssets";
import { createPreparedHeroLeasePool, preparedHeroKey } from "./preparedHeroLease";
import { useCommittedResource } from "./useCommittedResource";
import { selectCharacterSlot, useSocialStore } from "../../store/social/socialStore";
import { usesFittedAnimation } from "./animationFit";

type Model = ReturnType<typeof prepareVillager>;
const heroes = createPreparedHeroLeasePool<Model, WardrobePreview>();
const skipSubscription = () => () => {};
const noRevision = () => 0;
export const clearPreparedLocalHero = () => heroes.clear();
useSocialStore.subscribe((next, previous) => {
  const before = previous.view?.profile.id ?? previous.profileOwner;
  const after = next.view?.profile.id ?? next.profileOwner;
  // A reconnect clears the live social view but keeps its verified owner and
  // slot. Actual sign-out/account/slot changes retire the prepared character.
  if (before !== after || selectCharacterSlot(previous) !== selectCharacterSlot(next)) heroes.clear();
});

export function usePreparedHeroPreview(look: CharacterLook, local: boolean) {
  useSyncExternalStore(local ? heroes.subscribe : skipSubscription, local ? heroes.version : noRevision, noRevision);
  return local ? heroes.preview(preparedHeroKey(look)) : undefined;
}

/** Allocate only after commit. The selected local actor can be leased to one
 * scene at a time; remote/NPC actors retain ordinary independent ownership. */
export function usePreparedHero(create: () => Model, preview: WardrobePreview, local: boolean, active = true) {
  const owner = useRef(Symbol("selected-hero"));
  const latest = useRef(preview);
  const publish = useRef<((key: string, next: WardrobePreview) => void) | undefined>(undefined);
  useLayoutEffect(() => { latest.current = preview; publish.current?.(preparedHeroKey(preview.look), preview); }, [preview]);
  const [ready, setReady] = useState<{ create: () => Model; model: Model; active: boolean }>();
  const owned = useCommittedResource(useCallback(() => {
    const model = !local && active ? create() : null;
    return { model, dispose: () => model?.dispose() };
  }, [create, local, active]));
  useLayoutEffect(() => {
    if (!local || !active) return;
    let live = true;
    let release: (() => void) | undefined;
    let committed: { create: () => Model; model: Model; active: boolean } | undefined;
    const acquire = () => {
      if (!live || release) return;
      const shown = latest.current;
      const variant = [shown.scene.uuid, shown.hairSource?.uuid, shown.garmentBody?.uuid, shown.corsetScene?.uuid,
        shown.corsetSet, shown.look.female, shown.look.bag, usesFittedAnimation(shown.look), [...shown.look.removedClothing].sort().join(","),
        ...(shown.rookLayers ?? []).map(layer => layer.id + ":" + layer.scene.uuid),
        shown.rookLayers && JSON.stringify(Object.entries(shown.look.rookWardrobe?.slots ?? {}).sort()),
        ...shown.garments.map(garment => `${garment.item.id}:${garment.scene.uuid}`)].join("|");
      const lease = heroes.acquire(preparedHeroKey(shown.look), shown, owner.current, create, variant);
      if (!lease) return;
      const model = lease.model;
      release = () => lease.release(() => model.ponySway?.step(0, false));
      publish.current = lease.publish;
      const value = { create, model, active: true };
      committed = value;
      setReady(value);
      lease.publish(preparedHeroKey(shown.look), shown);
    };
    const unsubscribe = heroes.subscribe(acquire);
    acquire();
    return () => {
      live = false; unsubscribe(); publish.current = undefined;
      if (committed) committed.active = false;
      // Child mixers, cockpit constraints and shader decorators finish their
      // committed cleanup before another scene can acquire the same rig.
      // useCommittedResource also defers controller disposal one microtask.
      // Transfer on the following turn so its stale cleanup cannot reset the
      // bones after the incoming scene has seated/animated this hero.
      queueMicrotask(() => queueMicrotask(() => release?.()));
    };
  }, [create, local, active]);
  return local ? active && ready?.create === create && ready.active ? ready.model : null : owned?.model ?? null;
}
