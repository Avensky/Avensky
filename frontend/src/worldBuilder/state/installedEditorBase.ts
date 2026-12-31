import { prepareInstalledEditorBase, type InstalledEditorBase } from "../document/editorApplyRequest.ts";

const installedSourceUrl = "/world-builder/binational_practice_colliders.json";

/** Same installed source URL as the editor loader. Cache the exact document and
 * its raw-byte digest for this page; a failed fetch remains retryable. */
export function createInstalledEditorBaseLoader(fetchSource: typeof fetch = (...args) => fetch(...args)) {
  let cached: Promise<InstalledEditorBase> | undefined;
  return function loadInstalledEditorBase() {
    cached ??= (async () => {
      const response = await fetchSource(installedSourceUrl, { cache: "no-cache" });
      if (!response.ok) throw Error("The installed editor source is unavailable. Reload the world before testing.");
      return prepareInstalledEditorBase(await response.arrayBuffer());
    })().catch(error => { cached = undefined; throw error; });
    return cached;
  };
}

export const loadInstalledEditorBase = createInstalledEditorBaseLoader();
