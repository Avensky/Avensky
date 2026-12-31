import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readlink } from 'node:fs/promises';
import { basename } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const modes = ['headless', 'x11', 'software'];

export function linuxDisplayMode(args) {
  const flags = args.filter(arg => arg === '--linux-display' || arg.startsWith('--linux-display='));
  if (!flags.length) return null;
  const mode = args[args.indexOf('--linux-display') + 1];
  assert(flags.length === 1 && flags[0] === '--linux-display' && modes.includes(mode),
    'Use --linux-display once with headless, x11 or software.');
  return mode;
}

export function linuxDisplayOptions(mode) {
  if (!mode) return { headless: true, args: [] };
  assert(modes.includes(mode));
  return { headless: mode !== 'x11',
    args: [mode === 'x11' ? '--ozone-platform=x11' : '--ozone-platform=headless',
      ...(mode === 'software' ? ['--disable-gpu-compositing'] : [])] };
}

export function observedDisplayFlags(args) {
  return {
    headless: args.some(flag => flag === '--headless' || flag.startsWith('--headless=')),
    ozonePlatform: args.find(flag => flag.startsWith('--ozone-platform='))?.split('=')[1] ?? null,
    softwareCompositor: args.includes('--disable-gpu-compositing'),
    driverTracing: args.includes('--enable-gpu-service-tracing'),
  };
}

async function x11Tool(command, args) {
  return (await execute(command, args, { timeout: 5000, env: { ...process.env, LC_ALL: 'C' } })).stdout;
}

// Match the visible native X11 window to this browser process and fixture tab.
// The outer window may include browser UI around the measured gameplay viewport.
async function mappedFixtureWindow(pid, title) {
  const tree = await x11Tool('xwininfo', ['-root', '-tree']);
  const lines = tree.split('\n').filter(line => title && line.includes(title));
  for (const line of lines) {
    const id = /^\s*(0x[\da-f]+)\s/i.exec(line)?.[1];
    if (!id) continue;
    const properties = await x11Tool('xprop', ['-id', id, '_NET_WM_PID']);
    if (Number(/=\s*(\d+)/.exec(properties)?.[1]) !== pid) continue;
    const geometry = await x11Tool('xwininfo', ['-id', id]);
    if (!/Map State:\s*IsViewable/.test(geometry)) continue;
    const width = Number(/Width:\s*(\d+)/.exec(geometry)?.[1]);
    const height = Number(/Height:\s*(\d+)/.exec(geometry)?.[1]);
    if (width > 0 && height > 0) return { mapped: true, pidMatched: true, titleMatched: true, width, height };
  }
  return { mapped: false };
}

export async function inspectLinuxDisplay(mode, browser, page, pid) {
  const link = '/proc/' + pid + '/exe';
  const executable = await readlink(link);
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(link)) hash.update(bytes);

  const pageSession = await page.context().newCDPSession(page);
  let window, launch;
  try {
    const { bounds } = await pageSession.send('Browser.getWindowForTarget');
    window = { width: bounds.width, height: bounds.height, state: bounds.windowState };
    const session = await browser.newBrowserCDPSession();
    try { launch = observedDisplayFlags((await session.send('Browser.getBrowserCommandLine')).arguments); }
    finally { await session.detach(); }
  } finally { await pageSession.detach(); }
  const surface = await page.evaluate(() => ({
    screen: { width: screen.width, height: screen.height, devicePixelRatio },
    page: { width: innerWidth, height: innerHeight, visible: document.visibilityState === 'visible' },
  }));
  return { mode, platform: process.platform, executableName: basename(executable),
    executableSha256: hash.digest('hex'), ...launch, ...surface, window,
    x11Window: mode === 'x11' ? await mappedFixtureWindow(pid, await page.title()) : null };
}
