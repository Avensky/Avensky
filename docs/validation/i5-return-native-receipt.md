# Independent reader for the I-5 return native receipt

Road Integration revision `5bd9e1ec1451584663ce74bacf0d08d5b3acac2d` emits
one JSON document for the 4291 → 3608 stationary BRZ comparison. The older
validation CLI expects two trace files and a different source collision digest.
Use the single-document reader for this producer. Its pins cover the world,
navigation, collider release, both windings and the input for rows 5–35.
Each Rapier world supplies its own handle index and generation.

Changed files are this checkpoint and `scripts/validation/i5-return-receipt{,.test}.mjs`.
Validation parent is `87df9a86006cd7ec1bc2fff6d3c1edc729b036d3`.
Six offline tests passed, including reordered wheel records, different handle
generations, stale geometry, missing rows and downward normals.

```sh
node --test scripts/validation/i5-return-{receipt,native-contact-compare}.test.mjs
# From the pinned road checkout on the authorized Rust runner
node frontend/scripts/i5-sr905-return-native.mjs --run > return-native.json
# From the validation checkout
node scripts/validation/i5-return-receipt.mjs /path/to/return-native.json
```

The producer checks grounded wheels and takes each wheel handle, normal and
compression from the server suspension query. The reader requires its
`wheelContactSource` marker and checks wheel handles, normals and corner clearances
and reports the largest absolute compression difference by row and wheel.
It applies no measured-equivalence threshold to that difference. Road
Integration owns the native capture, followed by Independent Validation's
receipt check. Driven progression and the separate original-input Coronado
4600 → 4602 repeat remain open.

On validation parent `02568609e49f425375711f8c5c0353f9b82c4477`, the new
negative control reproduced acceptance of a legacy receipt with all expected
wheel IDs and collider handles but no attribution marker. The focused Node
command above now passes seven offline tests, including rejection of explicit
wheel-center ray attribution. Both producer versions use the same trial hash.
The separate chassis corner rays still supply the clearance measurement.
Road Integration owns capture on the pinned producer, followed by Independent
Validation running the single-document reader on its output.

On validation parent `392a79895b911307a4e68a915ac354bf81e29c33`, the reader
accepted a generated receipt missing the tested server revision. The pinned
producer now emits that revision separately from the source map revision.
The reader checks both and includes the tested code SHA in its summary.
The focused command above passed eight offline tests, including rejection
of a missing code SHA and substitution of the map SHA. Files and capture
commands are listed above. Road Integration's native receipt from the pinned
checkout is the next input for Independent Validation.
