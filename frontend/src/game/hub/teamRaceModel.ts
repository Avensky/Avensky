import { create } from "zustand";

export type RaceTeam = "red" | "blue";
type Racer = {
  slot: number;
  name: string;
  team: RaceTeam;
  place: number | null;
  lap_ms: number | null;
  withdrawn: boolean;
};

export type TeamHeat = {
  id: string;
  size: number;
  rookie_cup?: boolean;
  phase: "lobby" | "countdown" | "running" | "settling" | "results";
  seconds: number | null;
  scores: [number, number];
  winner: RaceTeam | "draw" | null;
  racers: Racer[];
  invite?: { state: "sent"; name: string } | { state: "received" | "reserved" } | null;
  you: { slot: number; payout: number | null } | null;
};

export type TeamRaceView = { world_id: number; formats: number[]; rookie_cup?: boolean; heat: TeamHeat | null };
export const useTeamRace = create<{ view: TeamRaceView | null }>(() => ({ view: null }));

const size = (value: number) => Number.isInteger(value) && value >= 2 && value <= 5;

export function receiveTeamRace(value: unknown, world: number | null) {
  if (value === null) {
    useTeamRace.setState({ view: null });
    return;
  }
  if (!value || typeof value !== "object") return;
  const view = value as TeamRaceView;
  if (view.world_id !== world || !Array.isArray(view.formats) || !view.formats.every(size)) return;
  const heat = view.heat;
  if (heat !== null && (!heat || !(heat.rookie_cup === true ? heat.size === 1 : size(heat.size)) || typeof heat.id !== "string" ||
      !["lobby", "countdown", "running", "settling", "results"].includes(heat.phase) ||
      !Array.isArray(heat.scores) || heat.scores.length !== 2 || !heat.scores.every(Number.isFinite) ||
      (heat.invite != null && (heat.invite.state === "sent" ? typeof heat.invite.name !== "string" :
        heat.invite.state !== "received" && heat.invite.state !== "reserved")) ||
      !Array.isArray(heat.racers) || heat.racers.length > heat.size * 2 ||
      !heat.racers.every(r => r && typeof r.name === "string" && Number.isInteger(r.slot) &&
        (r.team === "red" || r.team === "blue")))) return;
  useTeamRace.setState({ view });
}

export const raceTeamName = (team: RaceTeam) => team === "red" ? "Red team" : "Blue team";

export function raceSummary(heat: TeamHeat) {
  const size = heat.rookie_cup ? "Rookie Cup" : `${heat.size}v${heat.size}`;
  if (heat.phase === "lobby") return `${size} · ${heat.racers.length}/${heat.size * 2} at the grid`;
  if (heat.phase === "countdown") return `Starts in ${heat.seconds ?? 0}`;
  if (heat.phase === "running") return `${heat.racers.filter(racer => racer.place !== null).length}/${heat.racers.length} finished · ${heat.seconds ?? 0}s left`;
  if (heat.phase === "settling") return "Saving results…";
  if (heat.rookie_cup) {
    const first = heat.racers.find(racer => racer.place === 1);
    return first ? `${first.name} finished first` : "No finishers";
  }
  return heat.winner && heat.winner !== "draw" ? `${raceTeamName(heat.winner)} wins` : "Draw";
}
