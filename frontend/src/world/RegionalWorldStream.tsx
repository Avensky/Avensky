import { passengerBus } from "../game/social/busSeat";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { MapSnapshot } from "../store/world/worldStore";
import type { WorldLayout } from "../worldBuilder/document/layoutDocument";
import type { MapDocument, Triple } from "../worldBuilder/document/mapDocument";
import { useMotionView } from "../store/session/networkViews";
import { useHubStore } from "../game/hub/hubStore";
import {
  clearRegionalLocal, currentRegionalScope, publishRegionalLocal, sameRegionalScope,
  useRegionalStreamStore, type RegionalStreamScope,
} from "../store/world/regionalStreamStore";
import { claimRegionalRenderer, RegionalReadyDenied, reportRegionalReady, suspendRegionalRenderer } from "../net/regionalStreamClient";
import { createRegionalResidency } from "./regionalResidency";
import { regionalSourceHash, validateRegionalManifestStructure } from "./regionalManifest";
import { observeRegionalRenderedFrame } from "./regionalRenderedFrame";
import { cityWorkQueue } from "./cityWorkQueue";
import { regionalPayloadTransport } from "./regionalPayloadTransport";
import { prepareRegionalModels, type RegionalModelResource } from "./regionalPreparedModels";
import { RegionalModelContext, regionalModelsCommitted, type RegionalModelCommitments } from "./regionalModelContext";

type RegionalWorldStreamProps = {
  map: MapSnapshot;
  layout: WorldLayout;
  visible: boolean;
  children: (resident: WorldLayout) => ReactNode;
};

/** V2 sector records come from verified payloads. The complete admitted source
 * remains available to navigation and revision checks; v1 keeps its local path. */
export function RegionalWorldStream(props: RegionalWorldStreamProps) {
  const server = useRegionalStreamStore(state => state.server);
  if (!server || !currentRegionalScope(server) || server.map_revision !== props.map.map_revision ||
      server.source_hash !== props.map.regional_manifest?.source_hash) return null;
  return <RegionalWorldSession key={JSON.stringify([server.world_id, server.map_revision,
    server.source_hash, server.collision_index_digest, server.epoch, props.visible])}
    {...props} scope={server} />;
}

function RegionalWorldSession({ map, layout, visible, children, scope: initialScope }: RegionalWorldStreamProps & { scope: RegionalStreamScope }) {
  const [scope] = useState<RegionalStreamScope>(() => ({ world_id: initialScope.world_id,
    map_revision: initialScope.map_revision, source_hash: initialScope.source_hash,
    collision_index_digest: initialScope.collision_index_digest, epoch: initialScope.epoch }));
  const gl = useThree(state => state.gl), scene = useThree(state => state.scene), get = useThree(state => state.get);
  const [residency] = useState(() => {
    const listeners = new Set<() => void>();
    const source = { ...map, schema_version: 2, roads: [], buildings: [] } as MapDocument;
    let verified: Promise<void> | undefined;
    const controller = createRegionalResidency<RegionalModelResource>({ manifest: map.regional_manifest!,
      changed: () => { for (const listener of listeners) listener(); },
      prepare: async (sector, signal) => {
        // One source verification per installed snapshot; each bounded job
        // verifies its own owned and borrowed inputs before mounting them.
        verified ??= (async () => {
          validateRegionalManifestStructure(source);
          if (await regionalSourceHash(source) !== map.regional_manifest!.source_hash)
            throw new Error("The installed regional source changed.");
        })().catch(error => { verified = undefined; throw error; });
        await verified;
        signal.throwIfAborted();
        if (map.regional_manifest!.version === 2 || map.regional_manifest!.version === 3) {
          const objects = await regionalPayloadTransport.load(source, sector, signal);
          return map.regional_manifest!.version === 3 ? prepareRegionalModels(source, objects, signal) : objects;
        }
        const digest = await cityWorkQueue.enqueue(() => regionalSourceHash(source,
          [...sector.object_ids, ...sector.dependencies]), signal);
        signal.throwIfAborted();
        if (digest !== sector.source_hash) throw new Error("The road source could not be verified.");
        const ids = new Set([...sector.object_ids, ...sector.dependencies]);
        return layout.objects.filter(object => ids.has(object.id));
      },
    });
    return { controller,
      subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); },
      snapshot: () => controller.snapshot(),
    };
  });
  const view = useSyncExternalStore(residency.subscribe, residency.snapshot, residency.snapshot);
  const modelCommitments = useRef<RegionalModelCommitments>(new Map());
  const committed = useRef({ token: -1, visible: false, resources: view.residentResources });
  const models = useMemo(() => ({ resources: view.residentResources, committed: modelCommitments.current }), [view.residentResources]);
  const alive = useRef(false);
  const lifecycle = useRef(0);
  const publishing = useRef(false);
  const reportFailed = useRef(false);
  const motion = useRef<{ tick: number; time: number; position: Triple; velocity: Triple } | null>(null);
  const resident = useMemo(() => ({ ...layout, objects: view.residentObjects }), [layout, view.residentObjects]);
  const retry = useMemo(() => () => {
    if (!currentRegionalScope(scope) || !sameRegionalScope(scope, useRegionalStreamStore.getState().server)) return;
    useRegionalStreamStore.setState({ error: null });
    reportFailed.current = false;
    residency.controller.retry();
  }, [residency, scope]);

  useLayoutEffect(() => {
    committed.current = { token: view.mountToken, visible, resources: view.residentResources };
    publishRegionalLocal({ scope, resident: view.residentObjects.map(object => object.id),
      ready: visible ? view.readySectorIds : [], failed: view.failedSectorIds, pending: view.activeJobs + view.queuedJobs, retry });
  }, [scope, view, visible, retry]);

  useLayoutEffect(() => observeRegionalRenderedFrame(scene, gl, () => get().camera, () => {
    if (alive.current && committed.current.visible && regionalModelsCommitted(committed.current.resources, modelCommitments.current) && currentRegionalScope(scope) &&
        sameRegionalScope(scope, useRegionalStreamStore.getState().server))
      residency.controller.presented(committed.current.token);
  }), [scene, gl, get, scope, residency]);

  useEffect(() => {
    const generation = ++lifecycle.current;
    const owner = claimRegionalRenderer(scope);
    alive.current = true;
    if (!visible) suspendRegionalRenderer(scope, owner);
    return () => {
      alive.current = false;
      // React StrictMode replays effects against the committed controller.
      // Dispose only if a replacement setup did not reclaim this lifetime.
      queueMicrotask(() => {
        // This is an ownership generation, deliberately read after cleanup.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        if (lifecycle.current !== generation) return;
        suspendRegionalRenderer(scope, owner);
        residency.controller.dispose();
        clearRegionalLocal(scope, retry);
      });
    };
  }, [residency, scope, visible, retry]);

  useFrame(() => {
    const server = useRegionalStreamStore.getState().server;
    if (!visible || !alive.current || !sameRegionalScope(server, scope) || !currentRegionalScope(scope)) return;
    const state = useMotionView.getState(), me = passengerBus(state) ?? state.getMe(), hub = useHubStore.getState();
    const walker = hub.world === scope.world_id ? hub.actors[state.playerId] : undefined;
    const position = walker?.feet ?? me?.position;
    const tick = walker ? hub.tick : state.snapshot?.tick ?? state.tick ?? -1;
    const snapshot = state.snapshot;
    const time = snapshot?.simulation_time_s ?? (snapshot?.received_at_ms ?? performance.now()) / 1000;
    if (position && motion.current?.tick !== tick) {
      const before = motion.current, elapsed = before ? time - before.time : 0;
      const velocity: Triple = before && elapsed > 0 && elapsed < 1
        ? position.map((value, index) => (value - before.position[index]) / elapsed) as Triple : [0, 0, 0];
      // Teleports and recovery discontinuities are not travel predictions.
      if (Math.hypot(...velocity) > 160) velocity.fill(0);
      motion.current = { tick, time, position: [...position], velocity };
    }
    residency.controller.update({ position, velocity: motion.current?.velocity, required: server!.required });
    if (publishing.current || reportFailed.current || useRegionalStreamStore.getState().reporting) return;
    const publication = residency.controller.nextPublication();
    if (!publication) return;
    publishing.current = true;
    void reportRegionalReady(scope, publication.ready.map(sector => sector.id)).then(receipt => {
      if (alive.current && sameRegionalScope(scope, receipt) && currentRegionalScope(scope))
        residency.controller.acknowledge(publication.seq, receipt.ready);
    }).catch(error => {
      if (alive.current && sameRegionalScope(scope, useRegionalStreamStore.getState().server) && currentRegionalScope(scope)) {
        reportFailed.current = !(error instanceof RegionalReadyDenied);
        residency.controller.publicationFailed(publication.seq, error instanceof Error ? error.message : "Road preparation failed.");
      }
    }).finally(() => { publishing.current = false; });
  });

  return <RegionalModelContext.Provider value={map.regional_manifest!.version === 3 ? models : null}>
    <group name="regional-world-residency" userData={{ regionalEpoch: scope.epoch, residentObjectIds: view.residentObjects.map(object => object.id) }}>
    {children(resident)}
    </group>
  </RegionalModelContext.Provider>;
}
