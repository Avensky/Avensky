export type Rating = { mine: -1 | 0 | 1; hearts: number; dislikes: number };
export type Ratings = Record<string, Rating>;

// A heart buys one extra spin. Reserve two intervening songs before a
// repeat where possible, even across the station's rotation boundary.
export function songRotation<T extends { id: string; artist: string }>(
  tracks: T[], ratings: Ratings, previous?: T,
) {
  const wanted = tracks.filter(t => ratings[t.id]?.mine !== -1);
  const pool = wanted.length ? wanted : tracks;
  const favorites = pool.filter(t => ratings[t.id]?.mine === 1);
  const remaining = [...pool];
  if (pool.length > 2 && favorites.length < pool.length) remaining.push(...favorites);
  const bonus = new Set(remaining.length > pool.length ? favorites : []);
  const result: T[] = [];
  while (remaining.length) {
    const last = result.at(-1) ?? previous;
    const unique = remaining.filter(t => t.id !== last?.id);
    const spaced = unique.filter(t => t.id !== result.at(-2)?.id);
    const choices = spaced.length ? spaced : unique.length ? unique : remaining;
    const fresh = choices.filter(t => t.artist !== last?.artist);
    const candidates = fresh.length ? fresh : choices;
    // Place bonus copies early enough that one cannot get stranded at the end.
    const doubles = candidates.filter(t => bonus.has(t));
    const draw = doubles.length ? doubles : candidates;
    const next = draw[Math.floor(Math.random() * draw.length)];
    if (next.id !== last?.id || pool.length === 1) result.push(next);
    bonus.delete(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return result;
}
