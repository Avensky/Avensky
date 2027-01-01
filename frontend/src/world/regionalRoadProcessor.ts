import { prepareRoad, unpackRoad, type PreparedRoad, type RoadReply, type SurfaceJob } from "./regionalRoadPreparation.ts";

function startWorker() {
  return new Worker(new URL("./regionalPavement.worker.ts", import.meta.url), { type: "module" });
}

// One worker per live road stream. The stream's four fetch slots stay reserved
// until preparation finishes, so a slow device cannot build an unbounded queue.
export function roadProcessor(signal: AbortSignal, start: () => Worker = startWorker) {
  type Task = {
    job: SurfaceJob;
    resolve: (layers: PreparedRoad[]) => void;
    reject: (reason: unknown) => void;
  };
  let next = 0;
  let worker: Worker | undefined;
  const jobs = new Map<number, Task>();
  let timeout: ReturnType<typeof setTimeout> | undefined;

  function local(task: Task) {
    try {
      const { surface, paint } = task.job;
      task.resolve(prepareRoad({ ...task.job, surface: surface.slice(0), paint: paint?.slice(0) }));
    } catch (error) { task.reject(error); }
  }
  function close() {
    clearTimeout(timeout);
    worker?.terminate();
    worker = undefined;
    for (const task of jobs.values()) {
      if (signal.aborted) task.reject(signal.reason);
      else local(task);
    }
    jobs.clear();
  }
  if (!signal.aborted) {
    try {
      worker = start();
      worker.onerror = event => { event.preventDefault(); close(); };
      worker.onmessageerror = close;
      worker.onmessage = ({ data }: MessageEvent<RoadReply>) => {
        const task = jobs.get(data.id);
        if (!task) return;
        jobs.delete(data.id);
        if (!jobs.size) clearTimeout(timeout);
        else armTimeout();
        if (!data.parts) return task.reject(new Error("Invalid regional road geometry."));
        try { task.resolve(unpackRoad(data.parts)); }
        catch (error) { task.reject(error); }
      };
      signal.addEventListener("abort", close, { once: true });
    } catch { close(); }
  }
  function armTimeout() {
    clearTimeout(timeout);
    timeout = setTimeout(close, 8000);
  }
  return (surface: ArrayBuffer, paint?: ArrayBuffer, coastal = false, exit5a = false, crossing = false, west = false, rainbow = false, station = false, exit4 = false, caysBay = false, caysExtended = false) => new Promise<PreparedRoad[]>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const job = { id: ++next, surface, paint, coastal, exit5a, crossing, west, rainbow, station, exit4, caysBay, caysExtended };
    const task = { job, resolve, reject };
    if (!worker) return local(task);
    jobs.set(job.id, task);
    if (jobs.size === 1) armTimeout();
    // Leave the verified bytes in the cache for late paint and worker recovery.
    try { worker.postMessage(job); }
    catch { close(); }
  });
}
