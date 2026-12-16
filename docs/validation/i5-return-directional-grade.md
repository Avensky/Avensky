# I-5 return grade by travel direction

Independent Validation used the triangles emitted by road tooling
`c539e0476bc64d05c5c97f0ba9cd5fa825f256f7` for the disposable
`binational_practice` return from lane 4291 to 3608. The reader pins the
triangle bytes via their JSON digest, recomputes rise per horizontal run
across each row, then measures the face slope perpendicular to that row in
the forward direction. It ignores the producer's grade and status fields.

| World source | Steepest face | Forward slope | Across-row slope | Maximum grade | Faces at or above 3% |
| --- | ---: | ---: | ---: | ---: | --- |
| #638 at `8936913b77ce71f693213561c2d261402719a2d1` | 59 | −0.890% | +2.475% | 2.630% | None |
| Main at `e5538aceb9724de52be45b7444d93a65ec425bff` | 65 | −83.427% | −8.105% | 83.819% | 65–70 inclusive |

The 3% threshold is the existing fit envelope for this fixture. Road
Integration should inspect the forward drop between rows 32 and 33 first and
check the adjacent faces through row 36 when refitting on main. The test
measures authored game geometry. Native wheel contact, chassis clearance and
effective-room state remain open. The independent Coronado 4600→4602 repeat
still awaits its original trace or an authorized matched-pair reproduction.

## Reproduction

From a clean road-tool checkout at the revision above with both source
commits fetched, using Node 24:

```sh
node frontend/scripts/i5-sr905-return-surface.mjs 8936913b77ce71f693213561c2d261402719a2d1 > /tmp/return-control.json
node frontend/scripts/i5-sr905-return-surface.mjs e5538aceb9724de52be45b7444d93a65ec425bff > /tmp/return-main.json
```

From the validation checkout:

```sh
node --test scripts/validation/i5-return-directional-grade.test.mjs
node scripts/validation/i5-return-directional-grade.mjs /tmp/return-control.json /tmp/return-main.json
```

Validation parent `15829b91da47a34dc17b5b4643dd61b2924d11ea`.
This checkpoint, the reader and its test are the changed files. The rotated,
banked synthetic control passed for both triangle orientations and the
reader measured all 82 faces of each pinned surface.
