# Animated tree LOD and image audit

The [coastal pilot](REGIONAL_COASTAL_PILOT.md) already declares road and café dependencies.
Before adding vegetation, compare the available space with the smallest existing tree files.
Run these commands from the repository root with Node 24.

```sh
node scripts/assets/tree_lod_audit.mjs
node --test scripts/assets/test_tree_lod_audit.mjs
```

The default run reads the staging world catalog and the coastal test fixture.
It sums declared dependencies following the [regional manifest limit](../frontend/src/world/regionalManifest.ts)
and checks each tree’s most distant registered LOD individually. It handles designs with
different numbers of levels. Whole-file totals count identical digests once.
A file fitting the byte allowance would still require explicit support in the
[regional model contract](REGIONAL_MODEL_PILOT.md).

## First measurement

At revision `38420b5ee913751ba6e0c01e8728171cc805195a`, the catalog contains
30 tree designs across 84 files. The 2,097,152-byte limit leaves **280,960 bytes**
after 1,816,192 declared bytes for the road and café. Even the smallest registered
tree file has 5,142,280 bytes. None fits alongside the existing models.

| Birch 1 and Pine 3 selection | Declared bytes |
| --- | ---: |
| Both LOD0 files | 11,232,668 |
| Both LOD2 files | 11,087,220 |
| All six files | 33,462,840 |

Switching both models from near to far files reduces the declared total by only
145,448 bytes (1.29%). This measures encoded size. Geometry cost, texture reuse,
transfer timing, visual quality and phone performance need separate measurements.

## Local image check

When the six [recovered tree files](../scripts/assets/README.md) are available,
pass the private root containing their `models/` directory.

```sh
node scripts/assets/tree_lod_audit.mjs /private/recovery-root
```

The tool reads all six files locally, checks exact catalog hashes and sizes, and
counts identical embedded image bytes across distinct GLBs. It rejects external
resources and conflicting image ranges. It emits only aggregate image counts and
sizes. It never downloads, modifies, exports or publishes a model. The repeated
byte count is a screening estimate. Compatible samplers, formats, color spaces,
mipmaps, material slots and UV transforms still require review before sharing
textures. No placement or collider identity changes.

## Initial checkpoint

The catalog command ran successfully, all five focused tests passed under Node
24.22.3 and an unavailable recovery root returned exit code 1. Synthetic buffer
fixtures verify the range and hash logic. The private GLBs were unavailable
for this run, so actual image duplication remains unknown. Next, use the
verified private recovery root to measure repeated bytes. In parallel, map
material roles and sampler settings to distinguish shareable references. Preserve
the procedural coastal palette until geometry, alpha coverage, collision,
delivery and measured runtime budgets have all been checked.

## Texture binding checkpoint

Against parent `5fda8156a88c6d741ee2f673a36d4ce57b98776e`, the optional
local image check now reports `riverImages.bindings`. The catalog-only
command still needs no model data. The report counts core material slots
once per distinct file. For each image digest used in two or more slots,
it records one outcome.

- `matching` means all inspected slots agree on material role, declared PNG
  or JPEG format, alpha mode and mask cutoff, sampler filters and wrapping,
  double-sided state, base-color alpha, UV channel and texture transform.
  Omitted filters stay distinct from explicit choices. Matching indicates a
  candidate for review.
- `conflicting` means at least one of those properties differs.
- `withheld` covers unsupported formats or files with unhandled extensions.
  The separate `unsupportedFiles` count includes files whose extended
  bindings cannot be counted as core slots.

Missing core texture or sampler indices fail the local check. Whole-file
aliases do not inflate reuse. Two slots can already share a single physical
image range, so slot matches alone provide no estimate of bytes saved.

The aggregate binding receipt also counts opaque, mask and blend materials,
double-sided materials, base-color alpha below one and ignored cutoffs. Invalid
alpha modes, negative cutoffs, non-boolean double-sided flags and out-of-range
base-color factors fail closed. These are declared material properties, not a
rendered foliage, pass-through collision or decoded alpha-coverage result.

The catalog command and [environment audit](ENVIRONMENT_COST_AUDIT.md)
passed under Node 24.22.3. The same combined test command passed 42 tests
with zero skips. Synthetic GLBs exercised eight conflicting settings, file
and view aliases, unknown extensions and broken references. No private
files were inspected. The next independent check is to simulate failed
deliveries and measure fallback coverage per tier. Actual image decoding,
mipmaps, leaf cutouts and runtime sharing still need separate verification.

## Decoded alpha coverage

The optional recovered-tree audit can now decode the verified embedded PNG and
JPEG base-color images without exporting them. It applies each material's alpha
mode, mask cutoff and base-color alpha to the base-level texels. Opaque, masked
and blended bindings remain separate. Reused encoded images are decoded once,
while each material binding contributes its own coverage count.

```sh
python3 -B scripts/assets/tree_alpha_coverage.py /private/recovery-root
python3 -B scripts/assets/test_tree_alpha_coverage.py
```

The JSON receipt contains only aggregate file, material, image, byte and texel
counts. It omits paths, labels, model/material/image indices and digests. A
uniform masked binding is reported for review rather than silently accepted as
a useful leaf cutout. Invalid catalog identity, path traversal, GLB framing,
external images, missing bindings, unsupported image formats, decode failures
and invalid transparency fields fail closed.

The committed tests use generated GLBs and generated PNGs. They prove threshold
accounting, alpha scaling, distinct opaque/blend semantics, shared-image
deduplication, per-binding counts and safe recovered-root resolution. No
recovered model or private image was available or inspected for this source
slice. Actual leaf coverage, rendered edges, mip/filter behavior, wind motion,
collision pass-through, frame pacing and physical-device quality remain open.

### Shared foliage image decoding

On asset branch parent `8db6b8960eaa397a122e3665ed832c7c9e43ed15`, two
generated tree LODs sharing one PNG caused two Pillow opens even though the
receipt counted one distinct image. The audit now looks up the encoded digest
before decoding and reuses the alpha histogram across verified GLBs. Each
material still contributes its own coverage. A conflicting MIME declaration
on a reused image raises an error.

A second regression covers blended foliage with base-color alpha zero.
Previously, a three-texel fixture reported one transparent and two partial.
All three now count as transparent. Run the five Python tests with
`python3 -B scripts/assets/test_tree_alpha_coverage.py` and the nine related
Node tests with `node --test scripts/assets/test_tree_lod_audit.mjs`.
Both suites and the catalog-only audit passed. The next measurement belongs
to the authorized recovery operator running the two aggregate audits on the
same recovered tree set. Actual foliage appearance and frame timing remain
unmeasured here.

### Declared material and decoded coverage receipt gate

Run `asset-tree-receipt-reconcile-20261216T0612PT` resumed draft #627 from
exact remote parent `9a2e04d17a33ec9aba834d499c6c5634e59552fa`. The two
local-only audits can now be checked as one aggregate receipt before any shared
texture proposal. The gate requires identical verified-file counts, material
mode counts, double-sided and base-color-alpha state, ignored cutoff counts,
distinct embedded-image counts and encoded bytes. Decoded base-color bindings
must fit inside the declared texture slots, and mask/blend texel totals must be
internally complete.

The decoded audit now reports `baseColorAlphaBelowOne` and `ignoredCutoff` so
those material properties can be compared directly with the existing declared
binding receipt. The comparison output remains identifier-free: it contains
only aggregate material, image, slot, reuse-candidate and coverage counts. A
file, material, image-byte, slot or coverage mismatch fails closed.

After an authorized operator runs both audits against the same private root,
reconcile the aggregate JSON without exposing the root or model identities:

```sh
node scripts/assets/tree_lod_audit.mjs /private/recovery-root > /private/declared.json
python3 -B scripts/assets/tree_alpha_coverage.py /private/recovery-root > /private/decoded.json
python3 -B scripts/assets/tree_alpha_coverage.py --compare \
  /private/declared.json /private/decoded.json
```

Changed files are `scripts/assets/tree_alpha_coverage.py`, its focused test and
this checkpoint. Python compilation and six generated-GLB/PNG regressions
passed; the nine declared-tree tests and the wider 139-record owned asset,
collision, LOD and capture suite passed with zero failures or skips on Node
24.24.0. `git diff --check` passed. No private recovery root, model, texture,
catalog, installed map, renderer, native collider, staging service or physical
device was read or changed.

The next dependency remains the authorized recovery operator running both
aggregate audits on one exact recovered tree set. Rendered alpha edges, wind,
pass-through behavior, decoded/runtime sharing, cold/warm frame pacing and
physical-device quality remain separate evidence.

### Registered fallback coverage for one failed LOD file

Run `asset-tree-lod-outage-20261216T0712PT` continued draft #627 from exact
remote parent `c978ba7d60541a6effbe09403c819522343a6adf`. The catalog-only audit
now reports one delivery-outage scenario for every registered animated-tree
file. For a failed near or middle member it records the next coarser registered
candidate; for the most distant member it records the nearest finer candidate.
This is availability and declared-byte evidence, not a runtime fallback policy.

All 84 registered files across 30 designs have an alternate candidate. Fifty-four
outages have a coarser candidate and 30 far-tier outages have only a finer
candidate. None of those candidates fits beside the coastal pilot's existing
road and café dependencies under its 2 MiB manifest allowance. The largest
single substitution adds 3,105,252 encoded bytes relative to the failed member;
the worst candidate remains 8,533,672 bytes over that pilot allowance. These
figures do not justify raising a global or per-sector limit.

The regression also adds a synthetic one-level design and requires the receipt
to expose its missing alternate. Missing or duplicated intermediate levels,
ambiguous asset identities and invalid byte counts continue to fail closed.
Reproduce from the repository root with Node 24:

```sh
node --check scripts/assets/tree_lod_audit.mjs
node --test scripts/assets/test_tree_lod_audit.mjs
node scripts/assets/tree_lod_audit.mjs
```

The 10 focused tree records, wider 140-record owned asset/collision/LOD/capture
suite and six generated-GLB/PNG alpha regressions passed on Node 24.24.0 and
Python 3. The catalog-only JSON receipt SHA-256 is
`6604525a61cc92b0f133f5552d5e786f87ba2bcece9da99c27c01821f27cea55`.
`git diff --check` passed.

This slice reads committed public metadata only. It does not read or publish a
private model, activate a catalog entry, choose a renderer fallback, change an
installed world, or establish decoded memory, draw-call, frame-pacing, visual,
collision, staging or physical-device results. The authorized recovery operator
still owns the paired declared/decoded receipt; the existing capture operator
still owns the matched cold/warm playable-block comparison.

Next Assets step: bind this registered-candidate receipt to the aggregate
declared/decoded result when the authorized recovery root is available, and
reject any recovered set whose verified file roster no longer provides the
same outage coverage.

### Match verified river-tree files to their registered LODs

At asset parent `905738e1cbbce5987f0ad8e238e03184c871a68c`, the material
comparison used file, image and binding counts. Swapping two LOD payloads
between registered slots can preserve every one of those measurements.

The catalog audit, verified material report and decoded alpha report now
share a SHA-256 of the six ordered public catalog records (design, tier,
URL, encoded size and file SHA-256). The comparator requires all three to
match. The current Birch 1 / Pine 3 roster digest is
`1fa2b46da18ae7adbaf1429534943638e28e09ba4ab7ab252aed57d92cc24890`.
Only the aggregate digest is added to the receipts. Older unbound receipts
need regeneration before this comparison.

Run the focused checks from the repository root:

```sh
node --test scripts/assets/test_tree_lod_audit.mjs
python3 -B scripts/assets/test_tree_alpha_coverage.py
node scripts/assets/tree_lod_audit.mjs
```

Ten Node and six Python tests passed. Generated GLBs passed across the Node
and Python producers with catalog rows in reverse order. Swapping two
payloads and their expected hashes preserved all decoded counts but failed
receipt pairing. Changed tools are tree_lod_audit.mjs and
tree_alpha_coverage.py, with coverage in test_tree_alpha_coverage.py.

The recovery operator owns the next run of both tools on the same authorized
six-file tree set. Actual decoded material coverage and the separate cold/warm
playable-block frame capture remain open.
