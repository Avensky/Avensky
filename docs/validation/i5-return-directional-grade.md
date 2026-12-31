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

## Downstream taper landing

Validation parent `dee90254c36d80304a3c30156bcd76f19eba8a77`. Road Integration
supplied the inactive 4291 → 3608 taper at `e0c0102bb112d091e21c71b5a936c617cc57c0d1`.
The new independent reader pins the emitted triangle digest, checks both source
files against the world revision, and resolves lane 3608 to solid receiver
`bi-i5-1-0`. The two terminal corners lie on receiver triangle 0, with computed
vertical differences of 0 m at both ends. Since that triangle is convex and its
surface is planar, the entire straight 3.65 m terminal edge meets it within
the test tolerance of 0.000001 m. Maximum grade across 162 faces was 2.505526%.

Reproduce with Node 24. From a clean checkout of the road tool at the revision
above, with world `e5538aceb9724de52be45b7444d93a65ec425bff` fetched:

```sh
node frontend/scripts/i5-sr905-return-taper.mjs > /tmp/i5-taper.json
```

From the validation checkout with the same world commit fetched:

```sh
node scripts/validation/i5-return-taper-landing.mjs /tmp/i5-taper.json
node --test scripts/validation/i5-return-{directional-grade,axle-heights,corner-support}.test.mjs
```

The pinned taper check and all six supporting tests passed offline. Changed
files are this checkpoint and the taper landing script. Road Integration owns
the lateral pavement transition and adjacent lane clearance at row 33.
Independent Validation still needs the original Coronado trace or an authorized
matched native pair for the stock-BRZ crossing. Effective-room, driven and
device acceptance remain open.
