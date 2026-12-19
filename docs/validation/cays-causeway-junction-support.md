# Cays causeway directed junction support

Independent Validation on `pipeline/world-road-regressions`, parent
`864d62d1fa7773ad208bfdc5b6c144423022ce3e`. The exact target is the shared
San Diego–Baja road draft #638 at
`8936913b77ce71f693213561c2d261402719a2d1`. The fixture binds the complete
collision, navigation and authoritative vehicle-configuration blobs by
SHA-256 before measuring. It does not import a generated road helper.

The road candidate reprojects both directions of
`south-bay-coast-cays-causeway` at junction node 1400. The test reconstructs
the physical firm-pavement triangles from `bay-strand-2` and the causeway,
then clips the stock BRZ's front and rear wheel-center rails exactly through:

- both six-metre causeway lane ends, 11640 and 11641;
- incoming transitions 4508 → 11640 and 4511 → 11640; and
- outgoing transitions 11641 → 4509 and 11641 → 4510.

The 30 traces cover the center plus the 1.68 m front and 1.78 m rear track
widths. Exact barycentric intervals avoid a fixed sampling step. The largest
uncovered length is 0 m (floating residual below 9e-15 m), and the maximum
GPS-to-upper-support difference is 0.023268 m. Trace lengths range from
3.885682 m to 10.920193 m. Physical support transfers between
`bay-strand-2` and `south-bay-coast-cays-causeway` without an uncovered wheel
rail. A narrow synthetic control keeps its center supported while both wheel
rails are completely unsupported.

Current comparison heads inspected for contract drift were #520
`492d0f3a6327b0ed848f37ba6d2d097706c14ab4`, #542
`caba37eb04a172922e26814717fadec4c7c53c61`, #547
`5c9e787cbff4684f54b2b679f548d7207b2b1adb`, and main
`750cb15be6949ab64d5ac8a5c7b348f2ad17a4ef`. None is substituted for the
named #638 input.

Run from the validation checkout with Node 24:

```sh
git fetch origin 8936913b77ce71f693213561c2d261402719a2d1
node --check scripts/validation/cays-causeway-junction-support.test.mjs
node --test \
  scripts/validation/cays-causeway-junction-support.test.mjs \
  scripts/validation/i5-sr905-directed-wheel-width.test.mjs
```

This is revision-bound offline authored-geometry evidence. It is not native
suspension or wheel-contact evidence, chassis clearance, effective-room or
staging acceptance, wet/dry handling, two-player recovery, or a physical
device result. Road Integration owns the shared draft. The next independent
owner is an authorized native runner for the current Cays route, preserving
all four wheel contact IDs, minimum chassis clearance, uninterrupted forward
progress and reset count. The separate original-input Coronado 4600 → 4602
native repeat remains open and was not rerun here.
