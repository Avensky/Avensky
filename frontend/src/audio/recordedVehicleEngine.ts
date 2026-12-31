import { createBoxerVoice, isBoxerCoupe, loadBoxerBank, type BoxerBank } from "./boxerAudio.ts";
import type { ExternalEngineFeed } from "./recordedEngineContinuity.ts";
import { loadGarageAudioClip } from "./garageAudioClips";
import { createRecordedEngineContinuity, usesRecordedStarterEngine, type RecordedEngineInput } from "./recordedEngineContinuity";
import { peekVehicleAudio, type SharedVehicleAudio } from "./sharedAudio";
import type { VehicleSoundState } from "./vehicleSoundModel";
import type { VehicleAudioSettings } from "./audioSettings";

export type RecordedEngineIdentity = {
  accountId: string; characterId: string | null; playerId: string; roomId: number;
  vehicleId: string; respawns: number;
};
type WorldVoice = {
  owner: object; identity: RecordedEngineIdentity; context: AudioContext;
  buffer?: AudioBuffer; pull?: AudioBuffer; loading: boolean;
  bank?: BoxerBank;
  boxer?: ReturnType<typeof createBoxerVoice>;
  crossover?: { feed: ExternalEngineFeed; until: number };
};
const bridge = createRecordedEngineContinuity();
let world: WorldVoice | undefined;
function worldVoice(identity: RecordedEngineIdentity, context: AudioContext, buffer?: AudioBuffer) {
  const voice: WorldVoice = { owner: {}, identity, context, buffer, loading: false };
  if (isBoxerCoupe(identity.vehicleId)) {
    void loadBoxerBank(context).then(bank => {
      if (world === voice && bank) voice.bank = bank;
    });
  }
  // Usually already decoded during departure. Never start a past tap when a
  // slow fetch resolves, or replace a different driver's buffer.
  void loadGarageAudioClip("engine-pull", context).then(pull => {
    if (world === voice && pull) voice.pull = pull;
  });
  return voice;
}
const sameIdentity = (a: RecordedEngineIdentity, b: RecordedEngineIdentity) =>
  a.accountId === b.accountId && a.characterId === b.characterId && a.playerId === b.playerId &&
  a.roomId === b.roomId && a.vehicleId === b.vehicleId && a.respawns === b.respawns;

/** Only world-owned audio is released here. A world preparing behind the
 * garage cannot silence the still-visible departure sequence. */
export function silenceRecordedVehicleEngine() {
  world?.boxer?.stop();
  if (world) bridge.stop(world.owner);
  world = undefined;
}

export function createGarageRecordedEngine(vehicleId: string, runtime: SharedVehicleAudio) {
  if (!usesRecordedStarterEngine(vehicleId)) return;
  const owner = {};
  let ended = false, buffer: AudioBuffer | undefined;
  return {
    update(ready: AudioBuffer | undefined, input: RecordedEngineInput) {
      if (ended) return;
      buffer = ready;
      if (buffer) bridge.update(owner, runtime, buffer, input);
    },
    pause() { if (!ended) bridge.stop(owner); },
    handoff(identity: RecordedEngineIdentity) {
      if (ended || !buffer || identity.vehicleId !== vehicleId || !bridge.owns(owner)) return false;
      silenceRecordedVehicleEngine();
      const next = worldVoice(identity, runtime.context, buffer);
      if (!bridge.transfer(owner, next.owner)) return false;
      world = next;
      ended = true;
      return true;
    },
    stop() { ended = true; bridge.stop(owner); },
  };
}

export function updateRecordedVehicleEngine(identity: RecordedEngineIdentity | undefined, state: VehicleSoundState | undefined, settings: VehicleAudioSettings) {
  const runtime = peekVehicleAudio();
  if (!identity || !state?.running || !usesRecordedStarterEngine(identity.vehicleId) || !settings.enabled ||
      settings.master <= 0 || settings.engines <= 0 || !runtime || runtime.context.state !== "running") {
    silenceRecordedVehicleEngine();
    return;
  }
  if (world && (world.context !== runtime.context || !sameIdentity(world.identity, identity))) silenceRecordedVehicleEngine();
  if (!world) world = worldVoice(identity, runtime.context);
  const current = world;
  if (current.bank) {
    const now = runtime.context.currentTime;
    if (!current.boxer) {
      current.boxer = createBoxerVoice(runtime.context, current.bank);
      // Fade a running garage loop under the first recorded bands. Retain
      // its spatial route during handoff, then release the starter sources.
      if (current.buffer && bridge.owns(current.owner)) {
        const feed = bridge.update(current.owner, runtime, current.buffer, {
          rpm: state.rpm, load: state.load, engines: settings.engines, duck: 0,
        });
        if (feed) current.crossover = { feed, until: now + .32 };
      }
    }
    if (current.crossover && now >= current.crossover.until) {
      bridge.stop(current.owner);
      current.crossover = undefined;
    }
    return current.boxer.update(state, settings, current.crossover?.feed);
  }
  if (!current.buffer && !current.loading) {
    current.loading = true;
    void loadGarageAudioClip("engine-idle", runtime.context).then(buffer => {
      // Decode completion never starts audio: the next fresh, eligible world
      // tick decides. A failed optional asset stays on procedural fallback.
      if (world === current && buffer) current.buffer = buffer;
    });
  }
  return current.buffer ? bridge.update(current.owner, runtime, current.buffer, {
    rpm: state.rpm, load: state.load, engines: settings.engines,
    pedalRev: state.pedalRev, pull: current.pull,
  }) : undefined;
}

if (import.meta.hot) import.meta.hot.dispose(() => { silenceRecordedVehicleEngine(); bridge.stop(); });
