import { packRoad, prepareRoad, type SurfaceJob, type RoadReply } from "./regionalRoadPreparation.ts";

self.addEventListener("message", ({ data }: MessageEvent<SurfaceJob>) => {
  const reply: RoadReply = { id: data.id };
  try {
    reply.parts = packRoad(prepareRoad(data));
  } catch {
    self.postMessage(reply);
    return;
  }
  const buffers = new Set<ArrayBuffer>();
  for (const { positions, normals, indices } of reply.parts) {
    // Indexed geometry shares the original sector buffer across layers.
    buffers.add(positions.buffer as ArrayBuffer);
    buffers.add(normals.buffer as ArrayBuffer);
    if (indices) buffers.add(indices.buffer as ArrayBuffer);
  }
  self.postMessage(reply, { transfer: [...buffers] });
});
