/** Storage failures can cross window/worker realms, so compare the named DOM
 * error rather than relying on instanceof DOMException. Never clear drafts as
 * an automatic recovery: the user must choose which work to export or remove. */
export function worldProjectErrorMessage(error: unknown, fallback = "Could not open this world.") {
  const name = error && typeof error === "object" && "name" in error ? error.name : null;
  if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED")
    return "Device storage is full (quota reached). Export or delete an old device draft, then retry. Existing saved drafts are unchanged.";
  if (name === "SecurityError")
    return "This browser is blocking device storage. Allow site storage, then retry. Your world has not been saved.";
  return error instanceof Error ? error.message : fallback;
}
