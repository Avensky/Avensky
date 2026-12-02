const MODULE_FAILURE = /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|failed to load module script|unable to preload css for/i;
const RELOAD_MESSAGE = "Some game files could not load. Reload the game, then try entering the world again.";

/** A missing old chunk and a temporary fetch failure look alike in browsers.
 * Offer an explicit reload without claiming an update or changing saved choices. */
export function worldEntryFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "Could not enter the shared world.";
  const reloadRequired = MODULE_FAILURE.test(message);
  return { error: reloadRequired ? RELOAD_MESSAGE : message, reloadRequired };
}

/** Bound the code-loading wait. A late import may warm the cache, but it cannot
 * resume an expired entry attempt or admit a player on its own. */
export async function loadWorldEntry(signal?: AbortSignal) {
  signal?.throwIfAborted();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  try {
    return await Promise.race([
      import("./driveIntoOpenWorld"),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(Error("The driving code is taking too long to load. Try again when your connection is ready.")), 15000);
        if (signal) {
          abort = () => reject(signal.reason);
          signal.addEventListener("abort", abort, { once: true });
        }
      }),
    ]);
  } finally {
    clearTimeout(timeout);
    if (abort) signal?.removeEventListener("abort", abort);
  }
}

let reloading = false;
/** Called only by the visibly labelled recovery action, never by an error event. */
export function reloadGameFiles() {
  if (reloading || typeof window === "undefined") return;
  reloading = true;
  try { window.location.reload(); }
  catch (error) { reloading = false; throw error; }
}
