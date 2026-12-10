import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import type { RegionalManifest, RegionalSector } from "./regionalManifest.ts";
import { canonicalRegionalObject } from "./regionalPayload.ts";

type Triple = readonly [number, number, number];
export type RegionalSectorPhase = "known" | "requested" | "verified" | "ready" | "active" | "retained" | "failed";
export type RegionalPublication = { seq: number; ready: { id: string; source_hash: string }[] };
export type RegionalResidencyOptions = {
  maxConcurrent?: number; loadTimeoutMs?: number; maxAttempts?: number;
  preloadDistance?: number; lookaheadSeconds?: number; retainDistance?: number; releaseDelayMs?: number;
};
export type RegionalPreparedSector<Resource = unknown> = {
  objects: readonly LayoutObject[];
  resources?: ReadonlyMap<string, Resource>;
  release: () => void;
};
export type RegionalResidencySnapshot<Resource = unknown> = {
  version: number; mountToken: number;
  residentObjects: LayoutObject[];
  residentResources: ReadonlyMap<string, Resource>;
  preparedSectorIds: string[]; readySectorIds: string[]; desiredSectorIds: string[];
  failedSectorIds: string[]; acceptedSectorIds: string[];
  sectors: Record<string, RegionalSectorPhase>;
  activeJobs: number; queuedJobs: number; error: string | null;
  stats: { started: number; completed: number; released: number; peakResidentObjects: number };
};
type Slot = {
  sector: RegionalSector; wanted: boolean; prepared: boolean; rendered: boolean;
  attempts: number; error: string | null; retryAt: number; lastWanted: number; priority: number;
  release?: () => void;
};
type Job = { abort: AbortController; start: number; cancelled: boolean; timedOut: boolean };

const distance = (x: number, z: number, b: RegionalSector["bounds"]) => Math.hypot(
  Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]),
);
function approaches(x: number, z: number, toX: number, toZ: number, b: RegionalSector["bounds"], margin: number) {
  let from = 0, to = 1;
  for (const [start, delta, min, max] of [[x, toX - x, b[0] - margin, b[2] + margin],
    [z, toZ - z, b[1] - margin, b[3] + margin]]) {
    if (Math.abs(delta) < 1e-9) { if (start < min || start > max) return false; continue; }
    const a = (min - start) / delta, c = (max - start) / delta;
    from = Math.max(from, Math.min(a, c)); to = Math.min(to, Math.max(a, c));
    if (from > to) return false;
  }
  return true;
}
const same = (a: Iterable<string>, b: Iterable<string>) => [...a].sort().join("\n") === [...b].sort().join("\n");
const finiteTriple = (p?: Triple): p is Triple => !!p && p.length === 3 && p.every(Number.isFinite);
const bounded = (n: number | undefined, fallback: number, min: number, max: number) =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, n!)) : fallback;

/** Presentation residency owns records returned by the preparation adapter.
 * It does not partition authoritative physics. Scene resources mount only
 * after preparation, become ready after an actual draw, and remain pinned
 * until the server acknowledges their removal. Scope/connection fencing belongs
 * to the transport adapter, which creates a new controller for a new scope. */
export function createRegionalResidency<Resource = unknown>(config: {
  manifest: RegionalManifest;
  prepare: (sector: RegionalSector, signal: AbortSignal) => Promise<readonly LayoutObject[] | RegionalPreparedSector<Resource>>;
  changed?: () => void; now?: () => number; options?: RegionalResidencyOptions;
}) {
  const options = config.options ?? {};
  const concurrency = Math.floor(bounded(options.maxConcurrent, 2, 1, 4));
  const timeout = bounded(options.loadTimeoutMs, 6000, 50, 30000);
  const attempts = Math.floor(bounded(options.maxAttempts, 3, 1, 5));
  const preload = bounded(options.preloadDistance, 18, 0, 128);
  const lookahead = bounded(options.lookaheadSeconds, 2, 0, 6);
  const retain = Math.max(preload, bounded(options.retainDistance, 38, 0, 256));
  const releaseDelay = bounded(options.releaseDelayMs, 1200, 0, 10000);
  const clock = config.now ?? (() => performance.now());
  let time = clock(), disposed = false, sequence = 0, version = 0, mountToken = 0;
  let pending: RegionalPublication | null = null;
  let publicationError: string | null = null;
  let required = new Set<string>();
  let accepted = new Set<string>();
  const uncertain = new Set<string>();
  const jobs = new Map<string, Job>();
  const registry = new Map<string, { object: LayoutObject; signature: string; references: number; resource?: Resource }>();
  const slots = new Map<string, Slot>(config.manifest.sectors.map(sector => [sector.id, {
    sector, wanted: false, prepared: false, rendered: false,
    attempts: 0, error: null, retryAt: 0, lastWanted: time, priority: Infinity,
  }]));
  const stats = { started: 0, completed: 0, released: 0, peakResidentObjects: 0 };
  let mountKey = "", residentObjects: LayoutObject[] = [], residentResources: ReadonlyMap<string, Resource> = new Map();
  let cache: RegionalResidencySnapshot<Resource>;

  type Preparation = readonly LayoutObject[] | RegionalPreparedSector<Resource> | undefined;
  const owned = (result: Preparation) => result && !Array.isArray(result) ? result as RegionalPreparedSector<Resource> : undefined;
  function install(s: Slot, result: Preparation) {
    const lease = owned(result), objects = lease ? lease.objects : result as readonly LayoutObject[] | undefined;
    const resources = lease?.resources;
    const expected = new Set([...s.sector.object_ids, ...s.sector.dependencies]);
    if (!objects || objects.length !== expected.size || new Set(objects.map(object => object.id)).size !== expected.size ||
        objects.some(object => !expected.has(object.id))) throw Error("The prepared sector object set changed.");
    if (resources && [...resources.keys()].some(id => !expected.has(id))) throw Error("The prepared sector resource set changed.");
    // Validate the whole transfer before taking references. Equivalent shared
    // records reuse the first fetched object, preserving mounted GPU geometry.
    const records = objects.map(object => ({ object, signature: canonicalRegionalObject(object) }));
    for (const { object, signature } of records) {
      const current = registry.get(object.id);
      if (current && current.signature !== signature) throw Error("A shared regional object changed.");
      if (current && current.resource !== resources?.get(object.id)) throw Error("A shared regional resource changed.");
    }
    for (const { object, signature } of records) {
      const current = registry.get(object.id);
      if (current) current.references++;
      else registry.set(object.id, { object, signature, references: 1, resource: resources?.get(object.id) });
    }
    s.release = lease?.release;
  }
  function release(s: Slot) {
    for (const id of [...s.sector.object_ids, ...s.sector.dependencies]) {
      const current = registry.get(id);
      if (current && --current.references === 0) registry.delete(id);
    }
    const dispose = s.release; s.release = undefined; dispose?.();
  }

  function pinned(id: string) {
    return accepted.has(id) || uncertain.has(id) || !!pending?.ready.some(s => s.id === id);
  }
  function phase(s: Slot): RegionalSectorPhase {
    if (s.prepared) {
      if (!s.wanted && pinned(s.sector.id)) return "retained";
      if (accepted.has(s.sector.id)) return "active";
      return s.rendered ? "ready" : "verified";
    }
    if (s.error) return "failed";
    return jobs.has(s.sector.id) ? "requested" : "known";
  }
  function queued(s: Slot) {
    return s.wanted && !s.prepared && !jobs.has(s.sector.id) && s.attempts < attempts;
  }
  function refresh(notify = true) {
    const values = [...slots.values()];
    const mounted = values.filter(s => s.prepared);
    const key = mounted.map(s => s.sector.id).sort().join("\n");
    if (key !== mountKey) {
      mountKey = key; mountToken++;
      residentObjects = [...registry.values()].map(record => record.object).sort((a, b) => a.id.localeCompare(b.id));
      residentResources = new Map([...registry].flatMap(([id, record]) => record.resource === undefined ? [] : [[id, record.resource] as const]));
    }
    stats.peakResidentObjects = Math.max(stats.peakResidentObjects, residentObjects.length);
    cache = {
      version: ++version, mountToken, residentObjects, residentResources,
      preparedSectorIds: mounted.map(s => s.sector.id),
      readySectorIds: mounted.filter(s => s.rendered).map(s => s.sector.id),
      desiredSectorIds: values.filter(s => s.wanted).map(s => s.sector.id),
      failedSectorIds: values.filter(s => !!s.error).map(s => s.sector.id),
      acceptedSectorIds: [...accepted],
      sectors: Object.fromEntries(values.map(s => [s.sector.id, phase(s)])),
      activeJobs: jobs.size, queuedJobs: values.filter(queued).length,
      error: publicationError ?? values.find(s => s.wanted && s.error && s.attempts >= attempts)?.error ?? null,
      stats: { ...stats },
    };
    if (notify && !disposed) config.changed?.();
  }
  function fail(s: Slot, message: string) {
    s.error = message;
    s.retryAt = time + Math.min(2000, 250 * 2 ** Math.max(0, s.attempts - 1));
  }
  function prune() {
    let changed = false;
    for (const s of slots.values()) {
      if (!s.prepared || s.wanted || pinned(s.sector.id) || time - s.lastWanted < releaseDelay) continue;
      release(s);
      s.prepared = s.rendered = false;
      s.attempts = 0; s.error = null;
      stats.released++; changed = true;
    }
    return changed;
  }
  function pump() {
    if (disposed) return false;
    let changed = false;
    // Occupied support gets the next available slot before speculative preload.
    const candidates = [...slots.values()].filter(s => queued(s) && s.retryAt <= time)
      .sort((a, b) => Number(required.has(b.sector.id)) - Number(required.has(a.sector.id)) || a.priority - b.priority);
    for (const s of candidates) {
      if (jobs.size >= concurrency) break;
      const job: Job = { abort: new AbortController(), start: time, cancelled: false, timedOut: false };
      jobs.set(s.sector.id, job); s.attempts++; s.error = null; stats.started++; changed = true;
      Promise.resolve().then(() => {
        if (job.cancelled || disposed) return;
        return config.prepare(s.sector, job.abort.signal);
      }).then(result => {
        // A parser can complete after cancellation. Its returned ownership
        // still needs releasing even though its records must never mount.
        if (disposed || job.cancelled || jobs.get(s.sector.id) !== job) { owned(result)?.release(); return; }
        try { install(s, result); }
        catch (error) { owned(result)?.release(); throw error; }
        s.prepared = true; s.rendered = false; s.error = null;
        stats.completed++;
      }).catch(error => {
        if (disposed || job.cancelled || jobs.get(s.sector.id) !== job) return;
        time = Math.max(time, clock());
        fail(s, error instanceof Error ? error.message : "Sector preparation failed");
      }).finally(() => {
        if (jobs.get(s.sector.id) === job) jobs.delete(s.sector.id);
        if (disposed) return;
        time = Math.max(time, clock());
        prune(); pump(); refresh();
      });
    }
    return changed;
  }
  refresh(false);

  return {
    update(sample: { position?: Triple; velocity?: Triple; required?: string[] }, nowMs = clock()) {
      if (disposed) return;
      time = Math.max(time, Number.isFinite(nowMs) ? nowMs : time);
      let changed = false;
      if (sample.required) {
        const next = new Set(sample.required.filter(id => slots.has(id)));
        if (!same(required, next)) { required = next; changed = true; }
      }
      const p = finiteTriple(sample.position) ? sample.position : null;
      const v = finiteTriple(sample.velocity) ? sample.velocity : [0, 0, 0];
      // Bound extrapolation after discontinuous snapshots; the server supplies
      // occupied/swept requirements independently of this client prediction.
      const speed = Math.hypot(v[0], v[2]), scale = speed > 80 ? 80 / speed : 1;
      for (const s of slots.values()) {
        const near = p ? distance(p[0], p[2], s.sector.bounds) : Infinity;
        const ahead = p && approaches(p[0], p[2], p[0] + v[0] * lookahead * scale,
          p[2] + v[2] * lookahead * scale, s.sector.bounds, preload);
        s.priority = near;
        const wanted = required.has(s.sector.id) || near <= preload || ahead ||
          ((s.prepared || pinned(s.sector.id)) && near <= retain);
        if (s.wanted !== wanted) { s.wanted = wanted; changed = true; }
        if (wanted) s.lastWanted = time;
        const job = jobs.get(s.sector.id);
        if (job && !job.cancelled && !wanted && !pinned(s.sector.id)) {
          job.cancelled = true; job.abort.abort();
          s.attempts = Math.max(0, s.attempts - 1); s.error = null; changed = true;
        } else if (job && !job.cancelled && time - job.start >= timeout) {
          job.cancelled = job.timedOut = true;
          fail(s, "Sector preparation timed out"); job.abort.abort(); changed = true;
        }
      }
      // A timed-out non-cooperative loader still occupies its slot until it
      // settles. Retrying cannot create an unbounded set of abandoned jobs.
      changed = prune() || changed;
      changed = pump() || changed;
      if (changed) refresh();
    },
    snapshot: () => cache,
    presented(token: number) {
      if (disposed || token !== mountToken) return false;
      let changed = false;
      for (const s of slots.values()) if (s.prepared && !s.rendered) { s.rendered = true; changed = true; }
      if (changed) refresh();
      return changed;
    },
    nextPublication(): RegionalPublication | null {
      if (disposed || pending) return null;
      const ready = [...slots.values()].filter(s => s.wanted && s.prepared && s.rendered)
        .map(s => ({ id: s.sector.id, source_hash: s.sector.source_hash }));
      // Never request ordinary release of occupied support. Suspension is an
      // explicit transport operation for a covered/unmounted world instead.
      if ([...required].some(id => !ready.some(s => s.id === id))) return null;
      if (same(ready.map(s => s.id), accepted) && !uncertain.size) return null;
      pending = { seq: ++sequence, ready };
      publicationError = null; refresh();
      return { seq: pending.seq, ready: pending.ready.map(s => ({ ...s })) };
    },
    acknowledge(seq: number, acceptedReadyIds: string[]) {
      if (disposed || !pending || pending.seq !== seq ||
          acceptedReadyIds.some(id => !slots.get(id)?.prepared || !slots.get(id)?.rendered) ||
          new Set(acceptedReadyIds).size !== acceptedReadyIds.length ||
          !same(acceptedReadyIds, pending.ready.map(s => s.id))) return false;
      accepted = new Set(acceptedReadyIds); uncertain.clear(); pending = null; publicationError = null;
      prune(); refresh(); return true;
    },
    publicationFailed(seq: number, message = "Sector readiness was not acknowledged") {
      if (disposed || pending?.seq !== seq) return;
      for (const s of pending.ready) uncertain.add(s.id);
      pending = null; publicationError = message; refresh();
    },
    retry() {
      if (disposed) return;
      publicationError = null;
      for (const s of slots.values()) if (s.error) { s.attempts = 0; s.error = null; s.retryAt = time; }
      pump(); refresh();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const job of jobs.values()) { job.cancelled = true; job.abort.abort(); }
      jobs.clear(); accepted.clear(); uncertain.clear(); pending = null;
      for (const s of slots.values()) {
        if (s.prepared) release(s);
        s.prepared = s.rendered = s.wanted = false;
      }
      registry.clear();
      refresh(false);
    },
  };
}

export type RegionalResidency = ReturnType<typeof createRegionalResidency>;
