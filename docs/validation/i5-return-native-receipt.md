# Independent reader for the I-5 return native receipt

Road Integration revision `3e68bbffec9cdba4929cd3d06fa80411c8e744e4` emits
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

The producer asserts grounded wheels and reports secondary ray hits at each
fixed pose. The reader checks those ray handles, normals and corner clearances
and reports the largest absolute compression difference by row and wheel.
It applies no measured-equivalence threshold to that difference. Road
Integration owns the native capture, followed by Independent Validation's
receipt check. Driven progression and the separate original-input Coronado
4600 → 4602 repeat remain open.
