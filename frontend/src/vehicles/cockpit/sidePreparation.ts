// Spread the initial mesh scans across ordinary first-person frames. This
// never schedules callbacks or renders a hidden camera. Until a whole entry
// is proven, that surface keeps the unmodified render path.
export function sidePreparation(work: Generator<void>) {
  let done = false;
  return function advance() {
    if (!done) {
      const end = performance.now() + .4;
      do { done = Boolean(work.next().done); } while (!done && performance.now() < end);
    }
    return done;
  };
}
