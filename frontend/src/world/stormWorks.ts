export type WorkSite = {
  center: [number, number, number];
  yaw: number;
  started: number | null;
  paved: boolean;
};

export function workNotice(site: WorkSite, [x,y,z]: readonly number[]) {
  const [cx,cy,cz] = site.center;
  if (Math.abs(y-cy)>5 || Math.hypot(x-cx,z-cz)>145) return null;
  if (site.started === null) return "Storm debris · Keep clear";
  return site.paved ? "Lane closed · Use inland lanes" : "Repairs · Pass on open side";
}

// All arrival times are server seconds. Keep the barricades until the
// server removes the collision volume, even if an update is delayed.
export function workPhase(elapsed: number) {
  return elapsed < 32 ? "clear" : elapsed < 77 ? "patch" : "inspect";
}
