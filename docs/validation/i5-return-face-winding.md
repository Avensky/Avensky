# I-5 return collider face winding

Independent Validation measured the inactive 4291 → 3608 return at junction 1163.
Road tooling revision `4e8eaa7b2953e1eb16116f879fd4441328126f09` reads
`binational_practice` at `8936913b77ce71f693213561c2d261402719a2d1`.
The reporter independently reconstructed the collider, movement and combined hashes.
The combined SHA-256 was `df339ff7058cc3a71b32a09ea08d1bc87b7c573e36820a9d63a89acad1a08500`.

All 82 candidate faces have a negative Y normal. All 20 source pavement faces
have a positive Y normal across the four dependencies (source indices 214, 208,
192 and 193, with 2, 6, 4 and 8 faces respectively). The candidate has 81
interior edges with opposite traversal by adjacent faces and 84 boundary edges.
The entire strip therefore warrants a winding review even though its shared
edges agree. The measurement uses the signed cross product in game coordinates
and the server's terrain-grid triangle order from `authored_layout.rs`.

On Node 24, supply a clean read-only checkout of the road tooling at the SHA
above, containing the world commit in its Git object database. From the
validation branch run:

```sh
node --test scripts/validation/i5-return-mesh-review.test.mjs
node scripts/validation/i5-return-mesh-review.mjs "$road_checkout"
node scripts/validation/i5-return-mesh-review.mjs "$road_checkout" --require-upward
```

The two synthetic tests and the source report passed. The optional upward-face
comparison failed on 82 faces as expected. This is offline collision geometry
evidence. Road Integration and the native runner own the next comparison:
keep the vertices and vehicle pose fixed, reverse face order in a disposable
control, and record upper-side contact normals, collider IDs and suspension
support on both meshes. Native behavior and the separate original-input
Coronado 4600 → 4602 replay remain open.

## Matched native receipt contract

Validation branch parent `3758411934880739f130ec0b116690f9160bed6d`
adds `i5-return-native-contact-compare.mjs` for that next comparison. The
standalone checker requires the source and candidate receipts to bind the same
code revision, world revision, source collision digest, vertex-set digest,
stock-BRZ identity, input-trace digest and fixed poses. It rejects missing or
duplicate wheel names, stale collider attribution, non-unit normals, invalid
suspension values and reset counts. The optional parity gate requires all four
wheels at every pose, upward contact normals and zero resets on both face
orders.

Run the synthetic contract checks with Node 24:

```sh
node --check scripts/validation/i5-return-native-contact-compare.mjs
node --test scripts/validation/i5-return-native-contact-compare.test.mjs \
  scripts/validation/i5-return-mesh-review.test.mjs
node scripts/validation/i5-return-native-contact-compare.mjs \
  source-upward.json candidate-reversed.json --require-parity
```

The first two commands are offline source validation. The third is the
reproducible command for receipts produced by the authorized native owner and
has not been run with native data here. It must use the same pinned road tool
and world revisions above. This checkpoint does not change the candidate,
prove native contact, clear the winding failure, or substitute for the
original-input Coronado replay. Road Integration/native physics supplies the
two private receipts next, then Independent Validation records the matched
result on this branch.
