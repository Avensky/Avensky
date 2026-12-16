# Sweetwater full-route flyover versus landscaped I-5N mound

**Owner review only / inactive.** The new annotated aerial shows the long
westbound SR-54 to I-5 south flyover across the railway, river/banks, I-5 and
the crossing connector. The flyover is on embankments at its terminals only
and remains elevated through the middle, including over the separately
landscaped I-5N-side mound. Do not extend the earlier isolated rail-span model
into an alternating series of fill islands. The westbound-to-I-5 north
connector has a much shorter rail crossing and uses the large landscaped
infield at the freeway side (owner's yellow annotation).

## Scope and provenance

Reuse the earlier private county road centerline source identities and
regional frame; full source chains are:
- WB to 5S: 209325, 209350, 131449, 220911, 220913, 220914, 209315,
  139500 (through the receiving freeway merge).
- WB to 5N: 209320.
The earlier node/relative-level topology continues to govern junctions; node
levels are not measured elevations. The cached original freeway source
inventory provided these directed segments. The full route previews use the
same B-spline centerline fitter but fit the continuous target route for
review; they are not authority to replace the previous exact branch/merge
tangent or lane-topology solution. The full-length preview includes both
terminal approaches and extends beyond the screenshot.

Bare-earth source is the existing reviewed DEM. Local reference horizontal
factor remains 4.25x relative to regional 1:8 (0.53125 effective local scale),
with ground elevations also scaled to 0.53125 in this isolated preview.
This is not a new regional frame. Rail and bikeway alignment in this restored
preview is schematic, informed by the prior verified rail/path crossing and
riverbank reference, not a fresh survey or the previously verified exact
bikeway/rail coordinates. No change to the regional shore or river geometry
is proposed. Road profiles, widths, supports, decorative patterns and
illustrative water stage are not surveyed/as-built geometry.

## Separate support ownership

TerminalViaduct enforces exactly one continuous bridge interval between
two nonempty land-supported terminal intervals, validates that explicitly
required crossing envelopes are covered, and prevents its fill generator from
adding material inside its own elevated interval. It deliberately does not
flatten adjacent terrain or the separately owned mound. Neighbor fill layers
can remain below or beside a flyover only where clearance permits, with
protected cell masks retained. The base clearance conflict indicator refuses
to silently cut measured terrain. Independent ownership and clearance checks
should become defaults for the high-speed network's land/bridge classifier.

## Private review results (local model distances)

| Connector | Full modeled centerline | Continuous bridge interval | Support pattern |
|---|---:|---:|---|
| WB toward I-5 S | ~900 m | 205–495 m; 290 m span | 205 m initial approach, uninterrupted 290 m elevated region, ~405 m receiving approach |
| WB toward I-5 N | ~368.47 m | 205–249 m; 44 m span | graded approach, short rail bridge, large landscaped receiving infield |

Numbers are local **reference candidate** values, not surveyed lengths. The
end of the southbound flyover is placed near the first raised receiving
approach seen in DEM, not at the I-5 merging endpoint. The bridge includes
the red-marked central region; separate structural spans/pier placements
within it still need fitting. Existing mound is preserved near I-5 N rather
than treating it as solid support for the southbound flyover. Proposed
two 12-ft lanes, 5/10-ft shoulders remain on target connectors for this
preview; widths and transitions at actual diverges/merges are unresolved.
The visual reference uses red edge guides to identify the long viaduct only;
those are not gameplay markings.

Private terrain review reports zero own-fill vertices in the southbound span
and zero raised protected vertices. Four base clearance screen vertices at
the exact 495 m receiving abutment station have ~1.9–2.3 m clearance to
the illustrative soffit; the central gap is intact, but those landing details
must be resolved as an engineered abutment/transition rather than silently
lowering grade or asserting that clearance has passed. Proposed deck profiles
are shape-preserving illustrative splines, not independently measured
road grades. No structural pier safety certification; actual bridge piers,
rail/trail geometry, both-bank path clearance, over/under ordering, road
merges and native collision/drive validation remain held.

## Tests

Run the five source-only tests:
PYTHONPATH=scripts/gis python -m unittest discover -s scripts/gis -p 'test_review_sweetwater_terminal_viaduct.py'

They cover exactly one continuous span with two terminal approaches, no
intermediate fill by the flyover, uncovered obstruction rejection, independent
mound / maximum allowed fill preserving protected base, and invalid bounds.
No private source/derived geometry or renders committed to public Git.
No world install, merge, staging deploy or regional scale change.
