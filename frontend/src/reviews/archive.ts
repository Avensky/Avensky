import { alphaSession } from "../net/stagingAccount";
import type { LapReport } from "../game/qa/stagingLap.mjs";

declare const __REVIEW_COMMIT__: string;
export const build = typeof __REVIEW_COMMIT__ === "string" ? __REVIEW_COMMIT__ : "local";
export type Decision = "Approved" | "Changes requested";
type Frame = { jpeg: Blob; decision?: Decision; note?: string };
export type Live = {
  jpeg: Blob; revision: string; world: number; manifest?: string; collision?: string;
  x: number; y: number; z: number; mph: number; grounded?: number;
};
export type Item = { id: string; at: number; build: string } & (
  | ({ kind: "live" } & Live & Frame)
  | ({ kind: "study"; site: string; camera: string; position: number } & Frame)
  | { kind: "lap"; report: LapReport }
);
export type Picture = Exclude<Item, {kind: "lap"}>;

// Scope local history to this signed-in tester. Keep the email, credentials,
// raw guide and socket messages out of the archive. This is a local notebook,
// never an authority for approving a deployment.
async function open() {
  let scope = "local";
  if (location.origin === "https://staging.avensky.com") {
    const session = await alphaSession();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session.email.trim().toLowerCase()));
    scope = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("avensky.reviews.v1." + scope, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("entries", { keyPath: "id" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

let connection: Promise<IDBDatabase> | undefined;
window.addEventListener("avensky:leave-game", () => {
  void connection?.then(db => db.close(), () => {});
  connection = undefined;
});

async function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await (connection ??= open().catch(error => { connection = undefined; throw error; }));
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction("entries", mode);
    const query = operation(tx.objectStore("entries"));
    tx.oncomplete = () => resolve(query.result);
    tx.onabort = () => reject(tx.error ?? Error("Browser storage is unavailable"));
  });
}
export async function historyEntries(): Promise<Item[]> {
  const entries: Item[] = await transaction("readonly", store => store.getAll());
  return entries.sort((a, b) => b.at - a.at);
}
export async function save(item: Item) {
  await transaction("readwrite", store => store.put(item));
}
export async function forget(id: string) {
  await transaction("readwrite", store => store.delete(id));
}
export async function saveLive(frame: Live): Promise<void> {
  if (!frame.revision || !frame.jpeg.size || frame.jpeg.type !== "image/jpeg"
    || ![frame.world, frame.x, frame.y, frame.z, frame.mph].every(Number.isFinite)) throw Error("Incomplete live frame");
  await save({ ...frame, kind: "live", id: crypto.randomUUID(), build, at: Date.now() });
}
export async function saveLap(report: LapReport): Promise<void> {
  await save({ kind: "lap", id: "lap/" + build + "/" + report.startedAt, build, at: Date.now(), report });
}
