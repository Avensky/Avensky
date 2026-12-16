# Paired Sweetwater embankment and flyover geometry

**Owner-directed inactive review.** The owner identified two near-reflected
engineering forms: the broad landscaped hillside supporting SR-54 WB toward
I-5 N and the counterpart supporting I-5 N toward SR-54 EB; and the two larger
curved flyovers, SR-54 WB toward I-5 S (upper, longer) and I-5 S toward SR-54 EB
(lower, shorter). The planar forms are related; their elevations, lengths,
terminal support and receiving merges must remain independent. Do not treat
their geometric crossing as a junction.

## Source plan and reflection rule

Retain private directed source geometry from the previous review, including
the E Street feed and I-5 S receiving merges. A reflection axis was fitted to
the DEM-derived center of the river over the crossing. The two flyovers'
horizontal forms resemble each other but are not mathematically identical.
Reflecting the upper continuous-span centerline toward the lower shows the
lower elevated portion lies a median 5.14 m (maximum 8.78 m) from that reflected
path in this enlarged local reference. The upper extends beyond the lower
at the landings: reversing the comparison gives larger terminal differences
(upper-to-lower median 6.21 m, maximum 67.98 m). These metrics are diagnostic,
not a justification to snap either route to the reflection. The owner retains
the source-aligned plan and independently shaped entrance/exit radii. The
paired-plan and curve-mirror helper has no source coordinates embedded.

## Separate terrain and vertical profiles

Use the same rounded footprint and decorative rock/planting template on
both banks, reflected around the river axis, while fitting independent
crown levels to the corresponding ramp profile and actual measured ground.
No cutting of existing terrain; the paired infield candidates are independent
fill owners. Protected railway, bikeway, water and mainline cells, and both
flyover opening masks are excluded. Designed retaining details/rock armor
are still separate from structural hill shape. The private local preview
uses a pair of approximately 56 x 35 m ellipse radii and crown targets
6.3/6.0 m in local model elevation units (not surveyed). Actual infield
outlines and plant/stone patterns remain schematic. The full grid screen
retained zero raised protected vertices; candidate mirrored mask coverage
is 594/632 grid vertices respectively before final roadway/soffit clipping.

The longer upper connector continues its 205–495 m bridge interval, with no
intermediate supporting mound; the lower connector is assigned a continuous
260–478 m elevated interval, terminating beyond the independently modeled
rail crossing instead of floating its approaches. These are proposed model
station bounds only.

| Local reference | Full centerline | Elevated section |
|---|---:|---:|
| SR-54 WB toward I-5 S | 900.00 m | 290 m |
| I-5 S toward SR-54 EB | 681.53 m | 218 m |

The nearest modeled centerline crossing pair has upper/lower top elevation
14.69 m / 7.04 m, respectively (difference 7.65 m). A conservative nearby
center-sample screen uses both maximum asymmetric paved half-widths plus
1.25 m sample padding and 0.72 m illustrative upper slab depth. All 460
candidate overlapping sample pairs meet the chosen model clearance target
5.2 m; minimum modeled upper-soffit-to-lower-pavement separation is 6.70 m.
This is **not** surveyed or certified highway clearance. The screen flags
four existing terrain/slope probes at the upper receiving abutment; the
lower elevated interval has no equivalent base terrain headroom conflict
in the modeled 3 m ground-clearance screen. Actual pier/rail/trail clearance,
deck grade, bank/path positions, junction tapers and native collision tests
remain pending. Rail and bank trail in the restored broad preview are
schematic; don't substitute them for the earlier verified source alignments.

The measured DEM and source plan are retained. Local horizontal and
natural-terrain scale are 0.53125 in the previous isolated 4.25x reference
module relative to regional 1:8. No regional transform or source alignment
is being edited, and all dimensions are local game-reference values.
Proposed physical cross-section remains 2 x 12 ft lanes with 5/10 ft
shoulders. Red and blue deck guides are review markup only, not game paint.

## Validation and activation

Five new source-only tests cover reflection, matched footprint with
independent crowns, preservation of native/protected ground, independent
vertical crossing screen, and missing crossing rejection.

Run:
PYTHONPATH=scripts/gis python -m unittest discover -s scripts/gis -p 'test_review_sweetwater_paired_geometry.py'

Earlier terminal support rules remain in effect. Do not commit private source
exports, derived geometry, or visual models. No integration into the shared
world, main merge or staging deployment from this draft.
