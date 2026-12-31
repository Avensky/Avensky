# Saved Canyon T approach shoulders

Validation parent `acfefd0c612770d41b940ee67027d298aac4735f`. Target
#547 `f969b9dd9caec099497811adb15435b356910dcd`, synthetic Junction Block
layout SHA-256 `4b148f9371b1d8062c8401e473ee44dfaa2d96f058005a43e64d22d86304a309`.

At each of six paved shoulders, the fixture casts paired vertical Rapier
rays at 25%, 50% and 75% along each of 12 shared-edge segments. Each ray
is at most 1 cm from the edge, with the offset reduced on narrow tapers.
The two hits must identify the shoulder and the same adjacent driving lane
along the strip. The collision world contains only those shoulders and lanes.

All 216 pairs hit their respective colliders. The largest sampled height
difference was 0.0031 mm against the 5 mm seam limit. Raising the shoulders
by 20 mm in memory made all six exceed the limit. Two clean-target runs
produced report SHA-256 `f0152c70b2cd3a6ecd0673e79ba37938adbbc77ac0b5f48725c12f9f405e8816`.

From the validation checkout with Node 24 and locked frontend dependencies
in both checkouts, set TARGET to the isolated #547 checkout above:

```sh
node frontend/tests/fixtures/canyon-shoulder-seam.mjs "$TARGET" > canyon-shoulders.json
sha256sum canyon-shoulders.json
node --test frontend/tests/{otay-alternate-support,905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
```

Ten adjacent offline controls passed. Changed files are this checkpoint and
the standalone fixture. Next owner is the driven-replay owner. Measure
moving outside-wheel support and chassis clearance where east shoulder
`scene-circle-t-1-22` meets yield lane `scene-circle-t-1-23`.
