import { AnimationMixer } from 'three';

/** Audit-only instrumentation. Count actual Three interpolation evaluations;
 * do not use the instrumented controller for wall-time measurements. */
export function observeHubMotionWork(createMotion, root) {
  const clipAction = AnimationMixer.prototype.clipAction;
  const actions = [], rows = new Map();
  AnimationMixer.prototype.clipAction = function (...args) {
    const action = clipAction.apply(this, args);
    if (actions.includes(action)) return action;
    actions.push(action);
    const clip = action.getClip();
    const row = { tracks: clip.tracks.length, evaluations: 0, frames: 0 };
    rows.set(clip.name, row);
    for (const interpolant of action._interpolants) {
      const evaluate = interpolant.evaluate;
      interpolant.evaluate = function (...values) {
        row.evaluations++;
        return evaluate.apply(this, values);
      };
    }
    return action;
  };
  let controller;
  try { controller = createMotion(root); }
  finally { AnimationMixer.prototype.clipAction = clipAction; }
  const counts = () => Object.fromEntries([...rows].map(([name, row]) => [name, { ...row }]));
  const resetCounts = () => { for (const row of rows.values()) { row.evaluations = 0; row.frames = 0; } };
  resetCounts();
  return {
    controller, actions, counts, resetCounts,
    update(...args) {
      const before = [...rows.values()].map(row => row.evaluations);
      controller.update(...args);
      let index = 0;
      for (const row of rows.values()) if (row.evaluations > before[index++]) row.frames++;
    },
    dispose() { controller.dispose(); },
  };
}

/** Visit every shipped hub motion, interrupt a gesture, settle, then reactivate
 * locomotion after the completed fades have stopped evaluating. */
export const HUB_MOTION_WORK_PHASES = [
  { name: 'idle', frames: 60, speed: 0 },
  { name: 'walk', frames: 180, speed: .75 },
  { name: 'brisk', frames: 180, speed: 2.45 },
  { name: 'run', frames: 180, speed: 5.15 },
  { name: 'reverse-run', frames: 180, speed: 5.15, direction: -1 },
  { name: 'air', frames: 90, speed: 3, grounded: false },
  { name: 'landing', frames: 90, speed: 0 },
  { name: 'talk', frames: 150, speed: 0, gesture: 'talk' },
  { name: 'toss', frames: 120, speed: 0, gesture: 'toss' },
  { name: 'catch', frames: 180, speed: 0, gesture: 'catch' },
  { name: 'interrupt-talk-by-walking', frames: 120, speed: 2.45, gesture: 'talk' },
  { name: 'settled-idle', frames: 180, speed: 0 },
  { name: 'run-again', frames: 120, speed: 5.15 },
  { name: 'reset', frames: 90, speed: 0, reset: true },
];

export const motionEvaluationTotal = counts => Object.values(counts).reduce((sum, row) => sum + row.evaluations, 0);
export function subtractMotionCounts(after, before) {
  return Object.fromEntries(Object.entries(after).map(([name, row]) => [name, {
    tracks: row.tracks, evaluations: row.evaluations - before[name].evaluations,
    frames: row.frames - before[name].frames,
  }]));
}
