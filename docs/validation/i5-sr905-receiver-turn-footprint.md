# I-5/SR-905 receiver-turn heavy-truck footprint

Independent Validation reproduced Road Integration tool revision
`3bb2fb4789452eb46d45928f660e6d719c80bcc5` against the unchanged installed
source `f786ff72879b2acc134aae3755ae703cfd0e4f34`. Validation parent was
`234a821137390da547c4a055ee1f2dd55794e37b`. The standalone test archives the
pinned generator and its dependencies, regenerates
`south-bay-i5-sr905-receiver-turn-v1`, and hashes the complete result as
`bda9ca9b0e92a2e3d684d60a745b50c7ccfd8a60a6f091ddc8d3242b2d62efaf`.

The test does not use the generator's recorded wheel-screen result. It fits a
circle through independently selected center-row witnesses, checks every one
of the 33 row radii and widths, verifies the start and end tangents against
directed lanes 3602 and 4290, then reads the pinned staging vehicle record
directly from the source revision.

| Offline measurement | Result |
| --- | ---: |
| Turn center radius | 5.091161 m |
| Strip width | 3.650000 m |
| Pinned heavy-truck wheelbase | 7.065300 m |
| Radius available to outside front wheel center | 6.916161 m |
| Outside front wheel-center radius | 8.792532 m |
| Wheel-center overshoot | **1.876372 m** |
| Optimistic minimum center radius | 13.850029 m |

The wheel calculation uses the most favorable steady circular placement: the
inner rear wheel center is on the inside strip boundary. It omits tire width,
body overhang, steering stops, suspension movement and transient turn entry.
Those omissions can add constraints; they cannot make this 3.65 m constant-
radius footprint contain the four selected wheel centers. A synthetic radius
0.1 m above the solved minimum is retained as a passing formula control.

Run from the validation branch root with Node 24 and both revisions fetched:

```sh
git fetch origin 3bb2fb4789452eb46d45928f660e6d719c80bcc5 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-receiver-turn-footprint.test.mjs
```

Two offline cases pass. This is a newly scripted source-geometry reproduction,
not the original Road Integration calculation, native wheel contact, a driven
failure, staging acceptance, multiplayer evidence or physical-device evidence.

**Actionable failure:** keep this constant-radius turn inactive. Road
Integration owns a longer-radius or earlier-start receiver connection and must
recheck pavement support, grade and through-lane separation before native
replay. Independent Validation should repeat the same bound on its next named
revision. The separate Coronado 4600→4602 original-input gate still requires
the original trace and an authorized native runner for four wheel contacts,
minimum chassis clearance and uninterrupted forward progress.
