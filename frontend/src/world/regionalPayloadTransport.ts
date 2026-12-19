import { isAssetPath } from "../assets/assetPaths.ts";
import type { MapDocument } from "../worldBuilder/document/mapDocument.ts";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import { MAX_REGIONAL_PAYLOAD_BYTES, type RegionalSector } from "./regionalManifest.ts";
import { verifyRegionalPayload } from "./regionalPayload.ts";
import {
  createRegionalByteTransport, regionalByteTransport,
  type RegionalByteTransport, type RegionalByteTransportOptions,
} from "./regionalByteTransport.ts";

/** Verify sector meaning outside the shared raw-byte queue. A sector's model
 * dependencies may then use that same queue without holding their parent slot.
 * Every scope parses and verifies its own records even when raw bytes are shared. */
export function createRegionalPayloadTransport(options: RegionalByteTransportOptions & {
  bytes?: RegionalByteTransport;
} = {}) {
  const transport = options.bytes ?? createRegionalByteTransport(options);
  return {
    async load(map: MapDocument, sector: RegionalSector, signal: AbortSignal): Promise<readonly LayoutObject[]> {
      signal.throwIfAborted();
      const descriptor = sector.payload, manifest = map.regional_manifest;
      if (!descriptor || !manifest || ![2, 3].includes(manifest.version) || descriptor.format !== "avensky-regional-sector" ||
          descriptor.version !== (manifest.version === 3 ? 2 : 1) ||
          !/^[a-f0-9]{64}$/.test(descriptor.sha256) || !Number.isSafeInteger(descriptor.size) ||
          descriptor.size <= 0 || descriptor.size > MAX_REGIONAL_PAYLOAD_BYTES || !isAssetPath(descriptor.url) ||
          descriptor.url !== `/models/regional/${manifest.world_id}/${sector.id}.${descriptor.sha256}.bin`)
        throw Error("The regional sector payload descriptor is invalid.");
      const bytes = await transport.load(descriptor, signal);
      signal.throwIfAborted();
      return verifyRegionalPayload(map, sector, bytes.buffer, signal);
    },
    snapshot: transport.snapshot,
  };
}

export const regionalPayloadTransport = createRegionalPayloadTransport({ bytes: regionalByteTransport });
