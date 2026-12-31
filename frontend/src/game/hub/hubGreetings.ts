import type { HubActor, HubTarget } from "./hubStore";

export const greetingKinds = ["handshake", "high_five", "fist_bump"] as const;
export type GreetingKind = typeof greetingKinds[number];
export const greetingNames = { handshake: "Handshake", high_five: "High five", fist_bump: "Fist bump" };
export function nextGreeting(kind: GreetingKind): GreetingKind {
  return greetingKinds[(greetingKinds.indexOf(kind) + 1) % greetingKinds.length];
}
export type Greeting = { peer: string; kind: GreetingKind; progress?: number };
export type PartnerContact = { kind: GreetingKind; progress: number; other: readonly [number, number, number] };

function ready(a: HubActor) {
  return a.grounded && Math.abs(a.speed) < .035 && !a.bench && !a.taxi && !a.transition && !a.dead &&
    !a.swimming && !a.climbing && !a.parkour && !a.vaulting;
}

function facing(a: HubActor, b: HubActor) {
  const dx = b.feet[0] - a.feet[0], dz = b.feet[2] - a.feet[2], d = Math.hypot(dx, dz);
  return d >= .6999 && d <= .9001 && Math.abs(a.feet[1] - b.feet[1]) <= .0801 &&
    Math.sin(a.yaw) * dx + Math.cos(a.yaw) * dz >= .9399 * d &&
    Math.sin(b.yaw) * dx + Math.cos(b.yaw) * dz <= -.9399 * d;
}

/** Only reciprocal server records produce a target. The two actors use the
 * same snapshot, including slope height. No packet-supplied wrist transforms. */
export function resolveGreetings(actors: Record<string, HubActor>): boolean {
  for (const me of Object.values(actors)) {
    const g = me.greeting;
    if (!g) continue;
    const other = actors[g.peer];
    if (!other || other === me || !ready(me) || !ready(other) || !facing(me, other)) return false;
    if (g.progress === undefined) continue;
    const back = other.greeting;
    if (back?.peer !== me.id || back.kind !== g.kind || back.progress !== g.progress) return false;
    me.partner = { kind: g.kind, progress: g.progress, other: other.feet };
  }
  return true;
}

type View = { actors: Readonly<Record<string, HubActor>>; selected: HubTarget | null; nearby: HubTarget | null };
export function greetingPeer(view: View, player: string): string | undefined {
  const me = view.actors[player];
  if (!me || !ready(me)) return;
  if (me.greeting) return me.greeting.peer;
  const target = view.selected ?? view.nearby;
  if (target?.kind === "quest" || (target?.id === player && target.reachable)) return;
  let nearest: string | undefined, distance = Infinity;
  for (const peer of Object.values(view.actors)) {
    if (peer === me || !ready(peer) || !facing(me, peer)) continue;
    if (peer.greeting?.peer === player) return peer.id;
    if (peer.greeting) continue;
    const d = Math.hypot(me.feet[0] - peer.feet[0], me.feet[2] - peer.feet[2]);
    if (d < distance) { distance = d; nearest = peer.id; }
  }
  return nearest;
}

export function greetingChoice(me: HubActor, peer: HubActor, selected: GreetingKind) {
  if (me.greeting) return "cancel" as const;
  return peer.greeting?.peer === me.id ? peer.greeting.kind : selected;
}
