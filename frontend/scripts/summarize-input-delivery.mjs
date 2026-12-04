import { readFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const format = n => Number.isFinite(n) ? n.toFixed(1) : '—';

export function inputDeliveryTable(entries) {
  const lines = [
    '## Harbor input delivery',
    '',
    'Times are milliseconds. The command round trip includes the browser acknowledgment. The native event clock starts when Chromium timestamps the move. These intervals can overlap.',
    '',
    '| Process run | Gesture | Delivery | Host move round trip | Timestamp to DOM | Visual-state request to reply | Browser arrival to DOM | DOM to changed render | Native trace |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const { run, data } of entries) {
    const reference = data.inputControls.reference;
    const trials = reference ? [...data.trials, reference.trial] : data.trials;
    const captures = reference ? [...data.captures, reference.capture] : data.captures;
    const native = data.presentation.inputLatency.cases;
    for (const trial of trials) {
      const capture = captures.find(row => row.label === trial.label);
      const route = native.find(row => row.label === trial.label);
      const row = [run, trial.label, trial.status, format(capture?.commandRoundTripMs?.touchMove),
        format(trial.moveDispatchDelayMs), format(route?.visualState?.requestToReplyMs),
        format(route?.browserMainToDomMs), format(trial.firstMoveToRenderStartMs),
        route?.status ?? 'unavailable'];
      lines.push('| ' + row.join(' | ') + ' |');
    }
  }
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = process.argv.slice(2);
  if (!paths.length) throw Error('Pass at least one touch-orbit.json from an input-latency run');
  const entries = await Promise.all(paths.map(async path => ({
    run: basename(dirname(path)).replace(/^world-recovery-touch-input-/, ''),
    data: JSON.parse(await readFile(path, 'utf8')),
  })));
  console.log(inputDeliveryTable(entries));
}
