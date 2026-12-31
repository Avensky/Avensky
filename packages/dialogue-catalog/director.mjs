import { rankRequirementsMet } from "./rankDialogue.mjs";

// Pure, clock-injected dialogue scheduler. No DOM, sockets, timers or synthesis.
export function createDialogueDirector(catalog, options = {}) {
  const triggers = new Map(catalog.triggers.map(t => [t.id, t]));
  const groups = new Map();
  for (const entry of catalog.entries) {
    if (!groups.has(entry.triggerId)) groups.set(entry.triggerId, []);
    groups.get(entry.triggerId).push(entry);
  }
  const relationshipRank = ["stranger", "acquaintance", "friend", "best_friend"];
  const recent = [], seen = new Map(), cooldown = new Map(), listeners = new Set();
  const maxAge = 5000;
  let scene = null, active = null, snapshot = null, lastIdleAt = -Infinity, clock = 0, lastSpeakerId = null;
  function monotonic(now) {
    if (!Number.isFinite(now) || now < clock) return false;
    clock = now;
    return true;
  }
  function publish(next) {
    if (snapshot === next) return;
    snapshot = next;
    for (const listener of listeners) listener();
  }
  function clear() {
    active = null;
    publish(null);
  }
  function setScene(next) {
    if (scene?.key === next?.key && scene?.context === next?.context && scene?.speakerId === next?.speakerId) return;
    const speakerChanged = next && lastSpeakerId !== next.speakerId;
    clear();
    if (speakerChanged) {
      recent.length = 0;
      seen.clear();
      cooldown.clear();
      lastIdleAt = -Infinity;
    }
    if (next) lastSpeakerId = next.speakerId;
    scene = next ? {...next} : null;
  }
  function match(p, fields) {
    if (!Object.hasOwn(fields, p.field)) return false;
    const value = fields[p.field];
    return p.op === "eq" ? value === p.value : p.op === "gte" && typeof value === "number" && Number.isFinite(value) && value >= p.value;
  }
  function eligible(entry, event, trigger) {
    const e = entry.eligibility;
    if (e.contexts && !e.contexts.includes(event.context)) return false;
    if (e.predicates && !e.predicates.every(p => match(p, event.fields))) return false;
    if (e.minimumRelationship && (relationshipRank.indexOf(e.minimumRelationship) < 0 ||
        relationshipRank.indexOf(event.relationship ?? "stranger") < relationshipRank.indexOf(e.minimumRelationship))) return false;
    if (e.activePingRequired && (!event.pingId || event.fields.accepted !== true)) return false;
    const actors = event.actors;
    if (entry.type === "conversation" && (!actors.A || !actors.B || actors.A.id === actors.B.id ||
        !actors.A.consents || !actors.B.consents || (e.participants ?? 2) !== 2)) return false;
    if (entry.lines.some(line => !actors[line.speaker]?.consents)) return false;
    if (e.speakerSpecialty && (actors[e.speakerSpecialty.speaker]?.specialties?.[e.speakerSpecialty.id] ?? 0) < e.speakerSpecialty.minimum) return false;
    if (e.speakerRanks !== undefined && !rankRequirementsMet(e.speakerRanks, actors)) return false;
    if (trigger.universal && !e.universal) return false;
    return true;
  }
  function score(entry, actors) {
    const traits = entry.lines.map(l => {
      if (!l.personalityPreference) return 1;
      const value = actors[l.speaker]?.traits?.[l.personalityPreference] ?? 0;
      return Number.isFinite(value) ? Math.max(0, Math.min(5, value)) : 0;
    });
    // Prefer specific verified conditions; neutral lines remain a universal fallback.
    return 1 + traits.reduce((a,b) => a+b,0)/traits.length + 2*(entry.eligibility.predicates?.length ?? 0) + (entry.eligibility.speakerSpecialty ? 2 : 0) + (entry.eligibility.speakerRanks?.length ?? 0);
  }
  function choose(items, event) {
    const fresh = items.filter(e => !recent.includes(e.id));
    // Small pools can fit entirely inside history. Reuse the least recently
    // heard eligible entry once every variant has had a turn.
    if (!fresh.length && ["garage", "heroes", "wardrobe", "world_editor"].includes(event.context)) return items.reduce((oldest, item) =>
      recent.lastIndexOf(item.id) < recent.lastIndexOf(oldest.id) ? item : oldest);
    const pool = fresh.length ? fresh : items;
    let hash = 2166136261;
    for (const ch of event.id) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    const weights = pool.map(e => score(e, event.actors));
    let n = (hash >>> 0) / 4294967296 * weights.reduce((a,b) => a+b,0);
    for (let i=0; i<pool.length; i++) {
      n -= weights[i];
      if (n < 0) return pool[i];
    }
    return pool.at(-1);
  }
  function duration(line) {
    const readingTime = 850 + line.subtitle.trim().split(/\s+/).length * 330;
    return Math.min(9000, Math.max(2400, line.durationMs ?? readingTime));
  }
  function display(line, now) {
    const actor = active.event.actors[line.speaker];
    publish(Object.freeze({
      entryId: active.entry.id, lineId: line.id, triggerId: active.trigger.id,
      speakerId: actor.id, subtitle: line.subtitle, priority: active.trigger.priority,
      emotion: line.emotion, delivery: line.delivery, emoteCue: line.emoteCue ?? null,
      voiceProfile: line.voiceProfile, audio: null, expiresAt: now + duration(line),
    }));
  }
  function advance(now) {
    if (!active || !snapshot || now < snapshot.expiresAt) return;
    if (!active.entry.conversation || now - snapshot.expiresAt > maxAge) { clear(); return; }
    if (active.trigger.scope !== "self" && options.authorize?.(active.event, active.trigger.scope) !== true) { clear(); return; }
    const turn = snapshot.lineId.split(".").at(-1);
    if (active.entry.conversation.terminalTurns.includes(turn)) { clear(); return; }
    // v1 conversation edges are linear. Never replay earlier turns or guess a branch.
    const edge = active.entry.conversation.edges.find(e => e.from === turn);
    const line = edge && active.entry.lines.find(l => l.id.endsWith("." + edge.to));
    if (!line || active.visited.has(line.id)) { clear(); return; }
    active.visited.add(line.id);
    display(line, now);
  }
  function tick(now) {
    if (monotonic(now)) advance(now);
    return snapshot;
  }
  function remember(map, key, value, limit) {
    map.delete(key);
    map.set(key, value);
    if (map.size > limit) map.delete(map.keys().next().value);
  }
  function submit(event, now) {
    if (!monotonic(now)) return "clock";
    advance(now);
    const trigger = triggers.get(event.triggerId);
    if (!scene || event.sceneKey !== scene.key || event.context !== scene.context || !trigger ||
        !trigger.contexts.includes(event.context) || trigger.event !== event.event || trigger.source !== event.source) return "context";
    if (!event.id || !Number.isFinite(event.occurredAt) || event.occurredAt > now || now-event.occurredAt > maxAge) return "stale";
    if (!event.actors?.self || event.actors.self.id !== scene.speakerId || event.actors.self.consents !== true) return "speaker";
    if (trigger.scope !== "self" && options.authorize?.(event, trigger.scope) !== true) return "audience";
    if (trigger.requiresPingId && (typeof event.pingId !== "string" || !event.pingId)) return "ping";
    if (!event.fields || !trigger.predicates.every(p => match(p, event.fields))) return "predicate";
    const eventKey = JSON.stringify([event.sceneKey, trigger.dedupeGroup ?? trigger.id, event.correlationId ?? event.id]);
    if (seen.has(eventKey)) return "duplicate";
    remember(seen, eventKey, true, 1024);
    const key = JSON.stringify([scene.speakerId, trigger.id]);
    const last = cooldown.get(key);
    if (last !== undefined && now-last < trigger.cooldownSeconds*1000) return "cooldown";
    const idle = trigger.priority <= 10;
    if (idle && now-lastIdleAt < catalog.runtimePolicy.minimumIdleGapSeconds*1000) return "idle_gap";
    if (active && trigger.priority <= active.trigger.priority) return "busy";
    // Urgent dialogue may supersede even an otherwise non-interruptible lower
    // priority line. Equal priorities never interrupt; no delayed stale queue.
    if (active && !active.trigger.interruptible && trigger.priority < 100) return "busy";
    const items = (groups.get(trigger.id) ?? []).filter(e => eligible(e,event,trigger) &&
      (!options.acceptEntry || options.acceptEntry(event, e.id)) &&
      (!e.conversation || now-(cooldown.get("conversation:"+e.id) ?? -Infinity) >= (trigger.conversationCooldownSeconds ?? 0)*1000));
    if (!items.length) return "no_candidate";
    const entry = choose(items,event);
    const line = entry.conversation ? entry.lines.find(l => l.id.endsWith("."+entry.conversation.entryTurn)) : entry.lines[0];
    if (!line) return "no_candidate";
    active = {entry, trigger, event, visited:new Set([line.id])};
    remember(cooldown,key,now,512);
    if (entry.conversation) remember(cooldown,"conversation:"+entry.id,now,512);
    if (idle) lastIdleAt = now;
    recent.push(entry.id);
    if (recent.length > catalog.runtimePolicy.repeatHistorySize) recent.shift();
    display(line,now);
    return "started";
  }
  return {
    submit, tick, setScene, clear,
    getSnapshot: () => snapshot,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
