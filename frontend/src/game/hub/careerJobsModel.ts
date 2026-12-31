import { create } from "zustand";

export const activities = {
  diagnostic: "It Works on My Machine",
  familiarization: "One More Lap",
  time_trial: "Club Time Trial",
  daily_lap: "Daily Club Lap",
  team_race: "Casual Team Race",
} as const;

export type Activity = keyof typeof activities;
export type Gig = "coder" | "racing";
export type CareerReceipt = { attempt: string; activity: Activity; avb: number; bonus: number; lap_ms: number | null };

export type DrivingCareer = {
  gig: Gig | null;
  diagnostic_done: boolean;
  lap_done: boolean;
  diagnostics: number;
  time_trials: number;
  best_lap_ms: number | null;
  racing_bonus: number;
  last_receipt: CareerReceipt | null;
};

export type DailyJobs = {
  day: number;
  streak: number;
  login: boolean;
  lap: boolean;
  casual: boolean;
  competitive: boolean;
  login_amount: number;
  lap_amount: number;
  casual_amount: number;
  competitive_amount: number;
  reset_at: number;
};

type Point = [number, number, number];
export type CareerTrial = {
  id: string;
  world_id: number;
  activity: Activity;
  phase: "driving" | "verify" | "diagnose" | "retry" | "settling";
  checkpoint: number;
  checkpoints: number;
  target: Point | null;
  gates: Point[];
  sample_kph: number | null;
};

export const useCareerTrial = create<{ trial: CareerTrial | null }> (() => ({ trial: null }));

const point = (value: unknown): value is Point =>
  Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

export function receiveCareerTrial(value: unknown, room: number | null) {
  if (value === null) {
    useCareerTrial.setState({ trial: null });
    return;
  }
  if (!value || typeof value !== "object") return;
  const trial = value as CareerTrial;
  if (trial.world_id !== room || typeof trial.id !== "string" ||
      !Object.hasOwn(activities, trial.activity) ||
      !["driving", "verify", "diagnose", "retry", "settling"].includes(trial.phase) ||
      !Number.isInteger(trial.checkpoint) || trial.checkpoint < 0 ||
      !Array.isArray(trial.gates) || trial.gates.length < 4 || trial.gates.length > 32 ||
      trial.checkpoints !== trial.gates.length || trial.checkpoint > trial.checkpoints ||
      !trial.gates.every(point) || (trial.target !== null && !point(trial.target)) ||
      (trial.sample_kph !== null && !Number.isFinite(trial.sample_kph))) return;
  useCareerTrial.setState({ trial });
}

export function lapTime(milliseconds: number) {
  const minutes = Math.floor(milliseconds / 60_000);
  const seconds = ((milliseconds % 60_000) / 1000).toFixed(2);
  return minutes ? `${minutes}:${seconds.padStart(5, "0")}` : `${seconds} s`;
}
