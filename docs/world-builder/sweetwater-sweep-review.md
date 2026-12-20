# Sweetwater interchange — owner-directed smooth-sweep review

Status: **inactive**, extends #659 GPS-directed alignment, against shared world
draft #638 at 8936913b77ce71f693213561c2d261402719a2d1. This adds review code
only; no surveyed coordinates, screenshots, derived geometry, terrain,
navigation, collisions, source world, live saves or deployments.

## Required shape and order

The owner's Dec 16 Street View and aerial feedback replaces the earlier
oversized, uneven ramps. Maintain the existing 0.125 horizontal frame and
candidate 0.125 natural terrain vertical frame; leave playable lane and
vehicle dimensions physical. Fit both crossing sweeps to the directional
source; favor smooth gradual turns and tangent joins, not forced mathematical
symmetry. I-5 remains the low corridor. Street-side feed remains connected
from higher E Street; I-5 NB climbs to that feed, the added lane and the NB
lane continue climbing together, make a broad right turn, then meet the two
lanes from I-5 SB onto the elevated SR-54 east ridge. Preserve opposite
direction crossings and source node levels. Provide continuous usable
emergency shoulders on both outer edges; internal shoulders are tapered out
at the lane-add, not driven over or retained between the two joined lanes.
Use guardrails where there is a drop and embankment/retaining walls where
grounded. No bare-earth, source pseudo-level or visual image is a measured
deck or soffit height.

## Source and reproduction

The source IDs and topology refer to the private SanGIS/SANDAG Roads_All
inputs described in the #659
[freeway geographic source review](freeway-gps-alignment-review.md). Review
source terms before retrieving. The private local run used the cached class
1 and class 8 same-service files and the separately cached class 9 ramp
export from the earlier review, **not** a fresh homogeneous re-acquisition.
It confirms the four held source-node/relative-level joins; recheck the
full local E Street connection and class 9 provenance before geometry
admission. The Street-side feed maps to a source ramp into the NB sweep;
the source trace alone does not prove its street origin or actual lane count.
No exact-source coordinates or source-derived geometries are published.

Run with Python 3 and NumPy/SciPy installed in a private review environment
(the local run used SciPy 1.17.0):

```sh
python -m unittest discover -s scripts/gis -p test_review_sweetwater_sweeps.py -v
python scripts/gis/review_sweetwater_sweeps.py \
  /private/Roads_Freeway.geojson /private/Roads_Freeway_Transition.geojson \
  /private/Roads_Freeway_Ramp.geojson --output /private/sweetwater-sweeps
```

The solver checks named maintained directed edge IDs and endpoint
nodes/relative levels; it rejects inconsistent endpoints. Disconnected
source intersections are not joins. It chooses the highest minimum sampled
radius among constrained C2 cubic B-splines within a 1.25 game-metre
bidirectional sampled centerline discrepancy review budget. Exact path
endpoints and tangent directions at the two genuine shared merge nodes
are constrained; curvature is continuous within a spline, not claimed
across independent lane additions. The 30 game-metre radius screen is a
provisional review threshold, not an engineering or regulatory minimum.
Output is held automatically and must remain outside Git.

## Measured results

* Existing compiled 5S-to-54E road-row length: 300.328 game m, versus
  161.329 source m in the same frame. Existing 5N-to-54E route-row length
  310.057 game m, versus source approach + shared sweep 152.959 game m.
  Existing endpoints are differently positioned; this is indicative of
  the geographic mismatch, not a like-for-like station splice.
* Two crossing GPS cores (SB-to-EB and WB-to-SB before the downstream
  collector landing): 161.329 and 156.862 game m, approximately 3% apart.
* Matched source merge NB + feeder → shared sweep; SB + shared sweep →
  eastbound receiver. Node/level checks pass. The shared eastbound
  centerlines converge by design; these are not lane center assignments.
* Fitted SB curve: 1.095 game m max sampled discrepancy, 23.036 game m min
  sampled radius. Shared NB sweep: 0.68 / 27.01; WB-to-SB core: 0.69 / 28.63.
  **They remain held** by the provisional 30 m radius screen. NB approach
  and street-side feed pass the plan curve screen, as do the east receiver
  and WB-to-NB. These are plan-only passes.
* Proposed cross-section for a two-lane segment: 3.65 + 3.65 game m lanes,
  1.2 inner and 2.5 outer shoulder (11.0 m total), pending owner/physical
  fit. One-lane feed width 7.35 m; four-lane receiver width 18.3 m.
* Before the final 15 game m of the source NB/feed convergence, fitted
  centers approach to 0.725 game m: two independent 7.35 m sections **cannot
  fit**. This rejects activating overlapping shoulder envelopes. Next
  use distinct lane group offsets and a gradual gore/internal shoulder
  taper well before the shared center node; preserve the full outer
  shoulders and validate actual road/terrain occupancy.

Six focused synthetic tests passed. Real private source run passed the
route identity/join checks but **did not pass all geometry screens**.
No native drive, staging, or physical-device test ran.

## Next implementation

Fit smooth station-based lane-group offsets and shoulder tapers to the
source corridor (measure source departure; never silently widen, erase
or compress). Coordinate both crossing directions and I-5 mainline; fit
natural ridge surfaces with datum-bound terrain while treating road-deck
heights, soffits and clearances as separate structure data. E Street feed
must stay higher until the NB lane climbs to it; then enforce a shared
climb and grade-continuous turn onto SR-54 E. Do not select a deck height
from bare-earth or bridge LiDAR return alone. Rebuild road/collision,
support, paint, drainage, river, trolley and navigation in one inactive
candidate with stable IDs. Assert wheel support, clearance, merge/gore
behavior, curvature and pinch-free shoulders before native two-player
BRZ/truck replay, shared-world integration and staging review.
