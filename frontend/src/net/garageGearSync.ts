// No socket dependency in the garage or 3D dependencies in sign-in. Either
// side can load first. Only explicit equipment edits start a save.
import { garageCopyNumber } from "./garageCopyContext.ts";
import type { SettingId } from "./suspensionKits.ts";
import type { Ride } from "./rideSetup.ts";
import type { TireSetup } from "./tireSetup.ts";

type Gear = {
  ride: Ride;
  setting: SettingId | null;
  tires: TireSetup;
  stages: { tires: number; suspension: number };
};
export type GearSave = { revision: number; setup: Gear };
type Store = Pick<typeof import("./rideSetup.ts"), "saveTires" | "saveRide" | "installSuspension" |
  "saveBuild" | "rideFor" | "buildFor" | "subscribeGearChanges" | "fittedSetting"> &
  Pick<typeof import("./tireSetup.ts"), "tiresFor" | "validTireSetup"> &
  Pick<typeof import("./suspensionKits.ts"), "isSetting" | "sameRide" | "suspensionSettings"> &
  { validRide: (value: unknown) => value is Ride };
type Transport = (action: string, fields: Record<string, unknown>) => Promise<Record<string, unknown>>;
type Profile = { id: string; active_character_id?: string | null; progression?: { garage_gear?: Record<string,GearSave> } };
type Entry = { revision: number; saved?: Gear; pending?: Gear; attempt?: Gear; saving?: boolean; restored?: boolean;
  timer?: ReturnType<typeof setTimeout>; flush?: () => void };
type Session = { owner: string; slot: string; entries: Map<string,Entry> };
let session: Session | undefined;
let disconnected: Session | undefined;
let store: Store | undefined;
let send: Transport | undefined;
let failed: (() => void) | undefined;
let denied: ((error: unknown) => boolean) | undefined;
let restoring = false;

export function bindGearTransport(request: Transport, warn: () => void, rejected?: (error: unknown) => boolean) {
  send = request;
  failed = warn;
  denied = rejected;
}

function restore(active: Session, local: Store) {
  const { isSetting, sameRide, suspensionSettings } = local;
  restoring = true;
  try {
    for (const [key, entry] of active.entries) {
      const [vehicle, copy] = key.split("#");
      if (garageCopyNumber(vehicle) !== Number(copy)) continue;
      if (entry.pending && !entry.saving && !entry.flush) schedule(active,vehicle,Number(copy),entry);
      const setup = entry.saved;
      if (!setup || entry.pending || entry.saving || entry.restored) continue;
      const { ride, tires, stages, setting } = setup;
      if (!local.validRide(ride) || !local.validTireSetup(vehicle, tires) ||
          (setting !== null && (!isSetting(setting) || !sameRide(ride, suspensionSettings[setting].ride))) ||
          !stages || ![stages.tires, stages.suspension].every(n => Number.isInteger(n) && n >= 0 && n <= 3)) continue;
      entry.restored = true;
      local.saveTires(vehicle, tires);
      if (setting) local.installSuspension(vehicle, setting);
      else {
        // Rebuild the canonical detent order after a JSON database round trip.
        const { height, spring, compression, rebound, front, rear } = ride;
        local.saveRide(vehicle, { height, spring, compression, rebound, front, rear });
      }
      const next = { ...local.buildFor(vehicle).stages };
      for (const field of ["tires","suspension"] as const) {
        if (stages[field]) next[field] = stages[field];
        else delete next[field];
      }
      local.saveBuild(vehicle, { stages: next });
    }
  } finally { restoring = false; }
}

export function receiveGearProfile(profile?: Profile) {
  const slot = profile?.active_character_id;
  const records = profile?.progression?.garage_gear;
  if (!profile || !slot || !records) {
    // A reconnect can deliver a profile older than our last save receipt.
    // Carry each copy's confirmed revision and pending work, never socket callbacks.
    if (session) {
      disconnected = { owner:session.owner, slot:session.slot, entries:new Map() };
      for (const [key, entry] of session.entries) {
        clearTimeout(entry.timer);
        const { revision, saved, restored, pending, attempt } = entry;
        if (saved || pending) disconnected.entries.set(key,{ revision, saved, restored, pending, attempt });
      }
    }
    session = undefined;
    return;
  }
  if (!session || session.owner !== profile.id || session.slot !== slot) {
    session = disconnected?.owner === profile.id && disconnected.slot === slot
      ? disconnected : { owner:profile.id, slot, entries:new Map() };
    disconnected = undefined;
  }
  for (const [key, record] of Object.entries(records)) {
    const previous = session.entries.get(key);
    if (Number.isSafeInteger(record?.revision) && record.revision > (previous?.revision ?? 0) &&
        !previous?.pending && !previous?.saving)
      session.entries.set(key, { revision:record.revision, saved:record.setup });
  }
  // Missing records deliberately leave older device-only tunes alone.
  if (store) restore(session, store);
}

function changed(vehicle: string) {
  if (!store || restoring || !session || !send) return;
  const tires = store.tiresFor(vehicle);
  if (!store.validTireSetup(vehicle, tires)) return;
  const copy = garageCopyNumber(vehicle);
  const key = vehicle + "#" + copy;
  const active = session;
  const stages = store.buildFor(vehicle).stages;
  const setup: Gear = { tires, ride:store.rideFor(vehicle), setting:store.fittedSetting(vehicle),
    stages:{ tires:stages.tires ?? 0, suspension:stages.suspension ?? 0 } };
  const entry: Entry = active.entries.get(key) ?? {revision:0};
  active.entries.set(key,entry);
  entry.pending = setup;
  if (!entry.saving) schedule(active,vehicle,copy,entry);
}

function schedule(active: Session, vehicle: string, copy: number, entry: Entry) {
  const key = vehicle + "#" + copy;
  let retries = 0;
  // Group repeated +/- taps and a kit's multiple writes together so they
  // don't spend the shared command budget needed to leave the garage.
  clearTimeout(entry.timer);
  const flush = async () => {
    clearTimeout(entry.timer);
    entry.flush = undefined;
    if (active !== session || garageCopyNumber(vehicle) !== copy) return;
    entry.saving = true;
    try {
      while (active === session && send && store && entry.pending && garageCopyNumber(vehicle) === copy) {
        // A timeout may hide a committed write. The server returns its original
        // revision on an exact replay, then the latest edit can use that revision.
        const value: Gear = entry.attempt ?? entry.pending;
        const saved = entry.saved;
        if (saved && store.sameRide(saved.ride,value.ride) && saved.setting === value.setting &&
            saved.stages.tires === value.stages.tires && saved.stages.suspension === value.stages.suspension &&
            (["compound","front","rear","width","sidewall","pressure"] as const)
              .every(k => saved.tires[k] === value.tires[k])) {
          entry.pending = undefined;
          break;
        }
        entry.attempt = value;
        const reply = await send("garage_running_gear_save", {
          character_slot_id:active.slot, vehicle, garage_copy:copy, revision:entry.revision, setup:value,
        });
        if (active !== session) return;
        if (reply.key !== key || reply.character_slot_id !== active.slot || typeof reply.revision !== "number" ||
            !Number.isSafeInteger(reply.revision) || reply.revision <= entry.revision) throw Error("Invalid gear receipt");
        entry.revision = reply.revision;
        entry.saved = value;
        entry.restored = true;
        entry.attempt = undefined;
        if (entry.pending === value) entry.pending = undefined;
        retries = 0;
      }
    } catch (error) {
      if (active !== session) return;
      if (denied?.(error)) {
        // Never replay a definitive denial or guess a newer server revision.
        if (entry.pending === entry.attempt) entry.pending = undefined;
        entry.attempt = undefined;
        if (entry.pending) schedule(active,vehicle,copy,entry);
        failed?.();
      } else if (retries < 2) {
        entry.flush = flush;
        entry.timer = setTimeout(flush,750 * ++retries);
      } else {
        entry.flush = flush; // Keep the latest edit available for Drive Out.
        failed?.();
      }
    } finally { entry.saving = false; }
  };
  entry.flush = flush;
  entry.timer = setTimeout(flush,450);
}

// Send before the request changing the active career, copy or world. The
// actual Drive Out payload already contains the latest local settings.
export function flushGearSaves() {
  session?.entries.forEach(entry => entry.flush?.());
}

export function bindGearStore(local: Store) {
  store = local;
  local.subscribeGearChanges(changed);
  if (session) restore(session,local);
}
