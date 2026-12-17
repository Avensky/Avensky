# Sweetwater: engineered approach hills and uninterrupted bridge opening

Owner correction: the SR-54 connector toward I-5 S begins and ends atop
engineered fill embankments. The short railway/trail bridge has no additional
intermediate hill. Do not raise a central mound under or between the two
crossing decks. These artificial hills recur throughout San Diego; use reusable
graded terrain and landscape finishes, not long floating viaducts.

## Inactive local prototype

The prior local review established the two full-physical-width ramp ribbons
and their short bridge intervals. This change does **not** change their
centerlines, 2 x 12 ft proposed travel lanes, 5/10 ft shoulders, deck elevations,
bridge intervals, or the regional 1:8 horizontal map. The independent local
reference fit remains 4.25x horizontally relative to the compressed regional
frame, with integration still held.

The older earthwork helper considered source-by-source nearest road samples.
While the rail and bike reservations were protected, the side slopes of nearby
approaches could still create an unintended intermediate mound. The new
helper constructs individual full deck sweep reservations and a unified open
gap between the paired bridges. The outer lateral clearance halo (8 m in this
local review) is clipped against adjacent true land approach pads at the skewed
crossings so one ramp's opening does not absorb the other ramp's approach.
Full bridge sweeps remain inviolate. Exact station cutlines use interpolated
whole-road normals, consistent between approach and bridge.

Only land intervals outside bridge spans can generate approach fill. The
approach top extends 0.35 m outside the modeled shoulder where permitted;
rounded shoulders/constant middle slope/rounded toe are derived from an
integrated smoothstep grade function, nominally bounded at 1V:3H on uniform
flat base with no constraints. A limited-duration transition is not a surveyed
grade or universal embankment specification. Close to protected corridors,
retaining walls may be needed; use an explicitly designed concrete face
rather than marking every steep slope as concrete.

Every grid cell touching the shared opening, track/trail, water, wetland, bank
or spur exclusion is protected at all four vertices; the last pass restores
native grade, with no fill reintroduction. This is a no-new-fill operation,
not a cut through measured ground. The underlying terrain, not a new raised
island, remains between and under the bridges.

## Preview results

Using the same private local template and terrain:
- 48,616 terrain vertices; 18,487 intentionally raised by over 0.1 m.
- 20,505 cells withheld in all protected corridors, including 3,207 cells
  touching the combined bridge opening, and zero raised protected vertices.
- The local modeled opening is 1,950.57 m² including the outside lateral
  clearance; zero vertices within it raised. This is not a real measured area.
- 54WB toward I-5 S keeps 114.2 m of land approach and 32.4 m nominal short
  bridge. 98.34% of raw outside-bridge shoulder probes lie within 0.5 m of
  deck; all residual probes are within 1.5 m of the modeled bridge ends,
  inside the two-metre conceptual abutment-pad allowance. Structural support,
  collision and actual abutment fit still need validation.
- Adjacent 54WB toward I-5 N: 96.56% of raw outside-span shoulder probes
  meet the same tolerance; some gaps extend up to 7 m before a bridge end.
  Resolve those with properly designed toes/retaining transitions or adjusted
  span bounds rather than putting a mound in the shared opening.
- Bike, rail and river reservations retained. Deck and route geometry are
  unchanged from the preceding physical fit; clearances remain assumptions
  from that local fit, not surveyed values.

## Reusable appearance guidance

Planting/greenery is the default artificial embankment surface; use selected
stone/riprap armor on steeper exposed slopes and concrete only on designed
retaining faces, abutments and explicit surface patches. A reusable
classification helper returns native, planted, riprap and concrete surface
suggestions from grade, fill, allowed-area, pavement clearance, rock preference
and optional retaining masks. It does not place structural walls. Keep all
decorative fill, stones, and plant props clear of pavement, shoulder, trail,
railway, water, and bridge opening. Preview patterns are illustrative, not
a survey or exact recreation of the actual decorative design.

## Validation

Five focused tests cover shared gaps, skewed approach preservation, full cell
native ground, rounded slope grade, and protected material selection.
Use `PYTHONPATH=scripts/gis python -m unittest discover -s scripts/gis -p 'test_review_sweetwater_graded_approaches.py'`.
Prior short-span and route geometry tests remain relevant.

Source only; private source/derived coordinates, imagery, and renders stay
outside public Git. No regional change, world installation, main merge or
staging deployment. Still gated on physical layout transitions, measured
deck/path/rail grades, final abutment/support and native traversals.
