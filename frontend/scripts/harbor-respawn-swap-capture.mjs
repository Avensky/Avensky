import { createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const nativeCategories = [
  'disabled-by-default-gpu.service',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.invalidationTracking',
];

// The ordinary presentation recorder owns the CDP tracing session. In this
// diagnostic mode, also save its unfiltered batches for exact native-flow joins.
export function openRespawnSwapCapture(output, { angle = false } = {}) {
  const directory = mkdtempSync(join(output, 'respawn-swap-'));
  const partial = join(directory, 'native.partial.ndjson');
  const complete = join(directory, 'native.ndjson');
  writeFileSync(partial, '', { flag: 'wx', mode: 0o600 });
  const hash = createHash('sha256');
  let path = partial, categories = [], eventCount = 0, bytes = 0, sha256 = null;
  let failure = null, dataLossOccurred = null;
  return {
    startOptions(standardCategories) {
      categories = [...new Set([...standardCategories, ...nativeCategories, ...(angle ? ['gpu.angle'] : [])])];
      return {
        transferMode: 'ReportEvents',
        traceConfig: { includedCategories: categories, excludedCategories: ['*'],
          recordMode: 'recordUntilFull', traceBufferSizeInKb: angle ? 524288 : 262144 },
      };
    },
    collect(events) {
      if (!events.length || failure) return;
      try {
        // Write one CDP batch at a time. The diagnostic does not retain a
        // second copy of the whole native trace in the runner's heap.
        const batch = Buffer.from(events.map(event => JSON.stringify(event)).join('\n') + '\n');
        appendFileSync(partial, batch);
        hash.update(batch);
        eventCount += events.length;
        bytes += batch.length;
      } catch (error) {
        failure = error;
      }
    },
    finish(result) {
      dataLossOccurred = result?.dataLossOccurred === true;
      if (!failure && dataLossOccurred) failure = Error('Chromium dropped respawn swap trace events');
      if (!failure && eventCount === 0) failure = Error('Chromium returned an empty respawn swap trace');
      if (failure) throw failure;
      renameSync(partial, complete);
      path = complete;
      sha256 = hash.digest('hex');
    },
    receipt() {
      return { complete: path === complete, path: relative(output, path), format: 'ndjson',
        eventCount, bytes, sha256, categories, dataLossOccurred, ...(failure ? { error: String(failure) } : {}) };
    },
  };
}
