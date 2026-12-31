import { setWalkInput } from "./garageWalkInput.ts";

type Control = (x: number, y: number, turn: number, elapsed: number) => void;
type Subject = "roster" | "vehicle";
let binding: { control: Control; subject: Subject } | undefined;
let lastPoll = 0;

export function bindRosterSticks(control: Control, subject: Subject = "roster") {
  const owner = { control, subject };
  binding = owner;
  lastPoll = 0;
  return () => {
    if (binding !== owner) return;
    releaseRosterSticks();
    binding = undefined;
  };
}

export function releaseRosterSticks() {
  setWalkInput("stick", 0, 0);
  if (lastPoll) binding?.control(0, 0, 0, 0);
  lastPoll = 0;
}

/** Use the existing gamepad poll. Held sticks never start a second animation loop. */
export function readRosterSticks(x: number, y: number, turn: number, now: number, subject: Subject = "roster") {
  if (binding?.subject !== subject) return false;
  binding.control(x, y, turn, lastPoll ? Math.min(.05, Math.max(0, now - lastPoll) / 1000) : 0);
  lastPoll = now;
  return true;
}
