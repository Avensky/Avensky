import { unpackEmergencySignals } from "../vehicles/emergency/emergencySnapshot.ts";
import { unpackWorkPoses } from "./workSnapshot.ts";
import { unpackSemiHitches, unpackSemiStates } from "./semiHitches.ts";
import { unpackSmallCraft } from './smallCraftSnapshot.ts';
import { unpackBus } from './busSnapshot.ts';
import { isConstructionView } from '../vehicles/construction.ts';
import { isDriverAppearance } from '../game/characters/driverAppearance.ts';

/** Versioned self-contained snapshot tuples (v1 legacy, v2 tire effects, v3 drivers). Field order matches snapshot_wire.rs.
 * Normalize once at the network boundary; all gameplay/HUD stores keep one shape.
 * Full tuples need no previous state; snapshotDecoder restores deltas first.
 */
const fields = {
  entity: 'id kind vehicle_id room_id team position rotation speed rpm gear fuel temp engine_torque condition ultimate_fraction boost_fraction resource_mask cockpit_mask parking_brake cabin_mask cruise_target_kph cluster_mask vehicle_mask player_mask last_input_seq collider wheels combat health guard support barrage appearance flags wheel_mask'.split(' '),
  collider: 'nominal_wheel_center_y chassis_half_extents chassis_offset wheel_radius wheel_count'.split(' '),
  wheel: 'id position rotation radius wheel_speed steer_angle'.split(' '),
  health: 'hp max_hp respawn_remaining_s disabled_reason recovery_window_s revive_cooldown_s spawn_protection_s damage_seq last_attacker last_damage last_damage_kind kills deaths stats'.split(' '),
  stats: 'damage_dealt healing_done self_healing gas_burned_liters gas_gained_liters assists resurrections respawns current_kill_streak best_kill_streak'.split(' '),
  combat: 'assisted_target shot_origin impact_normal shot_weapon impact impact_time lock_yaw lock_pitch ram_blocked ram_remaining ram_charge_remaining stun_remaining ram_cooldown cannon_reload coax_reload basket_reload weapon cannon_shot shot ammo reload yaw pitch x y z role'.split(' '),
  guard: 'kind remaining_s cooldown_s shield_hp shield_max_hp break_seq panel panel_yaw dive_remaining_s dive_cooldown_s'.split(' '),
} as const;
type Row = Record<string, unknown>;
export function isWireObject(value: unknown): value is Row {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function isRoadPartMask(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0x3fff;
}
export const HOOD_TIED = 81;
export const HOOD_TOSSED = 82;
export function isHoodReading(value: unknown, mask: unknown): value is number {
  if (!isRoadPartMask(mask) || typeof value !== "number" || !Number.isInteger(value)) return false;
  const state = mask >> 12;
  return (state === 2 && value >= 1 && value <= HOOD_TIED) || (state === 3 && value === HOOD_TOSSED);
}
export function isSnapshotVersion(value: unknown): value is 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3;
}
function unpack(keys: readonly string[], value: unknown): Row {
  if (!Array.isArray(value) || value.length !== keys.length) throw new Error('Invalid compact tuple');
  const result: Row = {};
  for (let i = 0; i < keys.length; i++) result[keys[i]] = value[i];
  return result;
}
export function decodeCompactSnapshot(message: unknown) {
  try {
    if (!isWireObject(message)) return null;
    const wire = message;
    const version = wire.version;
    if (wire?.type !== 'snapshot_compact' || !isSnapshotVersion(version) || !Number.isSafeInteger(wire.world_id)) return null;
    const data = unpack(['tick','simulation_time_s','tick_dt_s','entities','match_state','asset_health','server_timing'], wire.data);
    // Indices refer to the already visibility-filtered entity rows. This
    // optional side table keeps old v3 clients and all non-towing tuples intact.
    let attachments: [number,number[]][] | undefined;
    if (isWireObject(data.server_timing) && data.server_timing.trailers !== undefined) {
      const { trailers, ...timing } = data.server_timing;
      if (!Array.isArray(trailers) || !Array.isArray(data.entities) || trailers.length > data.entities.length) return null;
      for (const entry of trailers) {
        if (!Array.isArray(entry) || entry.length !== 2 || !Number.isSafeInteger(entry[0]) ||
            entry[0]<0 || entry[0]>=data.entities.length || !Array.isArray(entry[1]) || entry[1].length !== 3 ||
            !entry[1].every((v:unknown) => typeof v==="number" && Number.isFinite(v) && Math.abs(v)<=180)) return null;
      }
      attachments=trailers;
      data.server_timing=timing;
    }
    if(isWireObject(data.server_timing) && (data.server_timing.drawbridge || data.server_timing.storm_works)) {
      const {drawbridge,storm_works,...timing}=data.server_timing;
      if (drawbridge) data.drawbridge=drawbridge;
      if (storm_works) data.storm_works=storm_works;
      data.server_timing=timing;
    }
    if (isWireObject(data.server_timing) && data.server_timing.logan_trolley !== undefined) {
      const { logan_trolley: trip, ...timing } = data.server_timing;
      if (!isWireObject(trip) || typeof trip.start !== "number" || !Number.isFinite(trip.start) || trip.start < 0 ||
          typeof data.simulation_time_s !== "number" || trip.start > data.simulation_time_s ||
          typeof trip.outbound !== "boolean") return null;
      data.logan_trolley = trip;
      data.server_timing = timing;
    }
    if (isWireObject(data.server_timing) && data.server_timing.construction !== undefined) {
      const { construction, ...timing } = data.server_timing;
      if (!isConstructionView(construction)) return null;
      data.construction = construction;
      data.server_timing = timing;
    }
    if (!Array.isArray(data.entities) || data.entities.length > 96) return null;
    const entities = data.entities.map((value: unknown) => {
      const entity = unpack(version >= 3 ? [...fields.entity, 'driver'] : fields.entity, value);
      if (entity.driver === null) delete entity.driver;
      else if (entity.driver !== undefined && !isDriverAppearance(entity.driver)) throw new Error('Invalid driver appearance');
      if (typeof entity.flags !== 'number' || !Number.isInteger(entity.flags) || entity.flags<0 || entity.flags>63 ||
          typeof entity.wheel_mask !== 'number' || !Number.isInteger(entity.wheel_mask) || entity.wheel_mask<0 || entity.wheel_mask>0xffffffff) throw new Error('Invalid bitmask');
      const flags=entity.flags, wheelMask=entity.wheel_mask;
      delete entity.flags; delete entity.wheel_mask;
      entity.collider = unpack(fields.collider, entity.collider);
      const health = unpack(fields.health, entity.health);
      health.defeated=Boolean(flags&1);
      health.stats = unpack(fields.stats, health.stats);
      entity.health = health;
      const combat = unpack(fields.combat, entity.combat);
      Object.assign(combat,{enabled:Boolean(flags&2),fire:Boolean(flags&4),hull_locked:Boolean(flags&8),ram:Boolean(flags&16),impact_static:Boolean(flags&32)});
      if (combat.assisted_target === null) delete combat.assisted_target;
      entity.combat = combat;
      const guard = unpack(fields.guard, entity.guard);
      if (guard.panel === null) delete guard.panel;
      entity.guard = guard;
      if (entity.barrage === null) delete entity.barrage;
      if (entity.wheels !== null) {
        if (!Array.isArray(entity.wheels) || entity.wheels.length > 32) throw new Error('Invalid wheels');
        entity.wheels = entity.wheels.map((wheel: unknown,index:number) => {
          const keys=version>=2?[...fields.wheel,'tire_contact']:fields.wheel;
          return {...unpack(keys,wheel),grounded:Boolean((wheelMask>>>index)&1)};
        });
      }
      return entity;
    });
    // Fresh health objects on every decode make absence a complete reset,
    // including when a delta returns to an intact keyframe.
    if (isWireObject(data.server_timing) && data.server_timing.road_parts !== undefined) {
      const { road_parts, ...timing } = data.server_timing;
      if (!Array.isArray(road_parts) || road_parts.length > entities.length) return null;
      for (const entry of road_parts) {
        if (!Array.isArray(entry) || entry.length !== 2) return null;
        const [row, bits] = entry;
        if (!Number.isSafeInteger(row) || row < 0 || row >= entities.length ||
            !isRoadPartMask(bits) || bits === 0) return null;
        const health = entities[row].health;
        if (!isWireObject(health) || health.road_parts !== undefined) return null;
        health.road_parts = bits;
      }
      data.server_timing = timing;
    }
    if (isWireObject(data.server_timing) && data.server_timing.hood !== undefined) {
      const { hood, ...timing } = data.server_timing;
      if (!Array.isArray(hood) || hood.length > entities.length) return null;
      for (const entry of hood) {
        if (!Array.isArray(entry) || entry.length !== 2) return null;
        const [row, reading] = entry;
        if (!Number.isSafeInteger(row) || row < 0 || row >= entities.length) return null;
        const health = entities[row].health;
        if (!isWireObject(health) || health.hood !== undefined || !isHoodReading(reading, health.road_parts)) return null;
        health.hood = reading;
      }
      data.server_timing = timing;
    }
    if (isWireObject(data.server_timing) && data.server_timing.drafting !== undefined) {
      const { drafting, ...timing } = data.server_timing;
      if (!Array.isArray(drafting) || drafting.length > entities.length) return null;
      for (const entry of drafting) {
        if (!Array.isArray(entry) || entry.length !== 2) return null;
        const [row, draft] = entry;
        if (!Number.isSafeInteger(row) || row < 0 || row >= entities.length ||
            entities[row].drafting !== undefined || !isWireObject(draft)) return null;
        const { strength, progress, ready, points } = draft;
        if (typeof strength !== "number" || !(strength >= 0 && strength <= 1) ||
            typeof progress !== "number" || !(progress >= 0 && progress <= 1) ||
            typeof ready !== "boolean" || typeof points !== "number" ||
            !Number.isInteger(points) || points < 0 || points > 0xffffffff) return null;
        const { skills } = draft;
        if (skills !== undefined) {
          if (!isWireObject(skills)) return null;
          const { drift, slipstream, tenths, pending } = skills;
          if (![drift, slipstream].every(n => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 0xffffffff) ||
              typeof tenths !== "number" || !Number.isInteger(tenths) || tenths < 0 || tenths > 20 ||
              (pending !== 0 && pending !== 50 && pending !== 100) ||
              (pending === 50 && tenths < 10) || (pending === 100 && tenths < 20)) return null;
          entities[row].drafting = { strength, progress, ready, points, skills: { drift, slipstream, tenths, pending } };
        } else {
          entities[row].drafting = { strength, progress, ready, points };
        }
      }
      data.server_timing = timing;
    }
    if (attachments) for (const [i,angles] of attachments) {
      if (entities[i].vehicle_id!=="sierra" || entities[i].trailer) return null;
      entities[i].trailer=angles;
    }
    if (isWireObject(data.server_timing) && data.server_timing.trailer_owners !== undefined) {
      const { trailer_owners, ...timing } = data.server_timing;
      if (!Array.isArray(trailer_owners) || trailer_owners.length > entities.length) return null;
      for (const entry of trailer_owners) {
        if (!Array.isArray(entry) || entry.length !== 2) return null;
        const [row, owner] = entry;
        if (!Number.isSafeInteger(row) || row < 0 || row >= entities.length ||
            typeof owner !== "string" || !owner.trim() || owner.length > 256) return null;
        const truck = entities[row];
        if (!truck.trailer || truck.trailer_owner !== undefined || owner === truck.id) return null;
        truck.trailer_owner = owner;
      }
      data.server_timing = timing;
    }
    // Resolve owned recovery loads first. An integrated semi cannot own
    // a recovery payload or acquire another truck's optional deck.
    if (isWireObject(data.server_timing) && data.server_timing.semi_hitches !== undefined) {
      const { semi_hitches, ...timing } = data.server_timing;
      if (!unpackSemiHitches(semi_hitches, entities)) return null;
      data.server_timing = timing;
    }
    if (isWireObject(data.server_timing) && data.server_timing.semi_states !== undefined) {
      const { semi_states, ...timing } = data.server_timing;
      if (!unpackSemiStates(semi_states, entities)) return null;
      data.server_timing = timing;
    }
    if (isWireObject(data.server_timing) && ("paddle_strokes" in data.server_timing || "paddle_crews" in data.server_timing || "sail_trims" in data.server_timing))
      data.server_timing = unpackSmallCraft(data.server_timing, entities);
    if (isWireObject(data.server_timing) && "bus_riders" in data.server_timing)
      data.server_timing = unpackBus(data.server_timing, entities);
    if (isWireObject(data.server_timing) && ("work_poses" in data.server_timing || "bed_poses" in data.server_timing || "bed_loads" in data.server_timing || "fork_transfers" in data.server_timing))
      data.server_timing = unpackWorkPoses(data.server_timing, entities);
    if (isWireObject(data.server_timing) && "emergency_signals" in data.server_timing)
      data.server_timing = unpackEmergencySignals(data.server_timing, entities, data.tick);
    return {type:'snapshot',world_id:wire.world_id,data:{...data,entities}};
  } catch { return null; }
}
