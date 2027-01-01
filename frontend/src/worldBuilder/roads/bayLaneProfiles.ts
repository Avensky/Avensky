// Vehicle metres from the reviewed South Bay sections at 9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac.
// Use one profile per carriageway on divided freeways. The median is outside
// that pavement. On a shared deck forward follows the authored guide.
const divided = { backward: 0, laneWidth: 3.65, median: 0, curbMargin: 0 } as const;

export const bayLaneProfiles = {
  // World Builder section-street-2. Keep roadProfiles' full catalog out
  // of the pavement worker. The builder tests check this specification.
  // Four through lanes on one urban slab. No freeway shoulders.
  avenue: { forward: 2, backward: 2, laneWidth: 3.35, width: 15.16, shoulder: .72, median: .32, curbMargin: 0 },
  localStreet: { forward: 1, backward: 1, laneWidth: 3.35, width: 7.92, shoulder: .45, median: .32, curbMargin: 0 },
  // Planning sections only. A public ramp trace alone does not establish its lane count.
  singleExit: { ...divided, forward: 1, width: 6.65, shoulder: 1.5 },
  urbanCarriageway: { ...divided, forward: 2, laneWidth: 3.35, width: 7.6, shoulder: .45 },
  oneWayArterial: { ...divided, forward: 3, laneWidth: 3.35, width: 11.49, shoulder: .72 },
  i5Through:   { ...divided, forward: 4, width: 17.9, shoulder: 1.65 },
  // The link tapers from 17.9 to 14.3 m. Its edge margins vary by station.
  i5Link:      { ...divided, forward: 3, width: 17.9, shoulder: null },
  i5Auxiliary: { ...divided, forward: 6, width: 27.9, shoulder: 3 },
  i5Taper:     { ...divided, forward: 5, width: 24.25, shoulder: 3 },
  // Exit 5A separates from the southbound link as a pair of lanes.
  // A third lane opens on the left before the signal at Palm.
  palmSouthExit: { ...divided, forward: 2, width: null, shoulder: null },
  palmTerminal:  { ...divided, forward: 3, width: null, shoulder: null },
  // Palm R4 flyover only. Keep both shoulders explicit at each station.
  // Its two lanes say nothing about the Palm through-road or other ramps.
  palmNorthFlyover: { ...divided, forward: 2, width: null, shoulder: null },
  sr54Through: { ...divided, forward: 4, width: 20.6, shoulder: 3 },
  sr54Feed:    { ...divided, forward: 2, width: 13.3, shoulder: 3 },
  sr54Taper:   { ...divided, forward: 3, width: 16.95, shoulder: 3 },
  // See strand-depth-district.md and coronado-bridge-geographic-fit.md at the
  // same revision. The bicycle trail is separate. Forward on the bridge is
  // mainland-bound and each curb margin is outside the five travel lanes.
  strand:   { forward: 2, backward: 2, laneWidth: 3.35, width: 19, shoulder: 2.4, median: .8, curbMargin: 0 },
  coronado: { forward: 3, backward: 2, laneWidth: 3.65, width: 19, shoulder: 0, median: 0, curbMargin: .375 },
} as const;

export type BayLaneProfile = (typeof bayLaneProfiles)[keyof typeof bayLaneProfiles];

// Compare a perpendicular cut through one pavement against its known profile.
// Below nominal can be intentional at a taper. A fit alone says nothing
// about which road this is, the markings, or support under the wheels.
export function bayLaneFit(profile: BayLaneProfile, width: number) {
  if (!Number.isFinite(width) || width <= 0) return "invalid";
  const lanes = (profile.forward + profile.backward) * profile.laneWidth;
  if (width < lanes + profile.median) return "too-narrow";
  if (profile.width === null) return "check-shoulders";
  return width < profile.width ? "below-nominal" : "fits";
}
