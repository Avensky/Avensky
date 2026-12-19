# Resumable private interior intake

`interior_intake.py` prepares an explicitly selected batch of privately held
interior sources. It pairs alternate downloads, inventories their contents,
audits embedded GLBs, and performs a conservative exact-resource repack when
the scoped checks pass. Source archives stay unchanged.

Run this on the machine that has the private source files. Input, output and
cache belong outside the public checkout. This command does not transfer files
to another machine, publish models, change the active world catalog, or install
a background service.

## Run a selected batch

The repository CI uses Python 3.12. GLB processing additionally requires NumPy
and Pillow. ZIP extraction uses the Python standard library; RAR extraction
requires the system libarchive shared library. Blender is optional for native
scene inspection.

```sh
python -m pip install numpy pillow
python scripts/assets/interior_intake.py \
  --input /private/interiors/inbox \
  --output /private/interiors/intake \
  --include sample_studio --include sample_theater
```

Keep a descriptive scene name in each archive filename. For example,
`sample_studio.rar` and `sample_studio_blender.rar` are alternate sources for one
interior. A generic `gltf.rar` or `blender.rar` needs an explicit identity before
it can be counted as a scene. Do not silently combine two different revisions
that happen to share a name.

The default scan considers top-level RAR, ZIP, GLB and Blender files. Repeat
`--include` to restrict a shared source directory to the intended batch. For
generic or nested filenames, supply a private JSON mapping with `--manifest`:

```json
{
  "files": {
    "sample_studio/gltf.rar": {"asset": "sample_studio", "role": "gltf"},
    "sample_studio/blender.rar": {"asset": "sample_studio", "role": "native"}
  }
}
```

Roles are checked against actual archive members. A download called `gltf.rar`
may contain an embedded `.glb`; a textual `.gltf` with external dependencies
currently goes to review. FBX/OBJ conversion is outside this adapter.

Add `--native` for serial Blender inspection, or `--preview` for inspection plus
an optional neutral overview. `--blender` selects an executable. The worker uses
factory startup and disables embedded script execution. An overview is evidence
for inspection; it is not a final material render or a measured floor plan.

## What preparation means

The automatic GLB path is scoped to self-contained embedded GLB 2 models and a
conservative set of supported features. Unsupported dependencies, extensions,
or validation findings stop at review. It does not fetch external files or
guess missing materials.

Exact repacking reuses identical resources within one model. It checks decoded
accessor bytes, images, materials, geometry, node transforms, hierarchy, bounds,
and placed primitive/triangle counts. It preserves the source's appearance data
and geometry; it does not establish rendered appearance or engine behavior.
Smaller files do not imply fewer rendered triangles, lower draw counts, or
improved frame time.

Numerical preparation remains separate from semantic review, physical scale,
building fit, collision, interaction setup, and runtime validation. An invalid
normal is a review item, not permission to run a generic automatic repair.

## Resume and receipts

The output directory holds the stage cache and inventory reports. Cache reuse
is based on source content, processing code, configuration and relevant tool
identity. Receipts also record output file lengths and hashes; an old completed
flag alone is insufficient. Missing or altered outputs must be rebuilt.

Each stage is completed atomically. A failure in one scene does not discard
verified results from another. Rerunning the same selected batch reuses valid
completed work. Keep the output directory between runs so the next invocation
can resume.

`inventory.json`, `inventory.csv` and `STATUS.md` retain earlier asset rows when
a subset is processed. Each row states whether it was checked in the latest run.
An old row is not newly verified just because it appears in the cumulative table.
Sources and stage receipts retain their hashes and provenance.

Use `--retry-failed` to rerun cached execution errors after resolving their cause.
Changed source content, processing code or relevant tool identity creates a new
cache entry. A review finding is retained until a reviewed correction or adapter
change addresses it. Supply one source revision per scene/format; conflicting
different revisions need explicit selection.

One process owns an output directory at a time. The `.run-lock` prevents
overlapping scheduled runs. After an interrupted process, confirm that no runner
is active before removing that stale lock and retrying. Configurable member,
expanded-byte, disk-reserve and worker-timeout limits are shown by `--help`.

Archive extraction rejects escaping paths, links, conflicting targets and
configured size/count overruns. These checks protect the local intake operation;
they are not a general sandbox for arbitrary source software.

## Review and delivery

Read the generated inventory and review findings before making assets available
to the game. Native inspection and a preview can assist review, but neither
establishes that a prop is independently usable or that a room fits a building.
Component separation, material corrections, collision and level-of-detail
decisions require their own recorded recipes and evidence.

After review, prepare an approved publication manifest and use the
[existing private delivery route](README.md#choose-the-existing-storage-route).
Successful full byte and SHA-256 readback is distinct from world activation and
in-game verification. Do not upload private originals, derivatives or textures
as public GitHub artifacts.

Typical statuses are:

| Status | Meaning |
| --- | --- |
| `needs_name` | A source needs an explicit scene identity. |
| `awaiting_sources` / `awaiting_gltf` | The requested source or embedded GLB is absent. |
| `prepared_awaiting_native` | GLB preparation passed; native source is absent. |
| `prepared_pending_native_audit` | GLB preparation passed; native inspection has not run. |
| `prepared_pending_visual_review` | Scoped GLB and native checks passed; human/engine review remains. |
| `review_required` | A content or supported-feature finding blocks automatic preparation. |
| `error` | Execution failed; inspect the private diagnostic and retry after fixing the cause. |

Exit code `0` means the selected run has no execution/review blocker, not that
the models are game ready. Exit `2` reports review/error rows or unassigned input
names; exit `1` indicates that the runner could not start or complete its outer
operation. Review the status table for missing-source states even on exit `0`.

## Validation

The focused tests use authored synthetic inputs. Existing asset-test discovery
includes the new test module; no frontend or Rust build is needed for this local
tooling change. Optional real-source validation must keep models and detailed
source receipts private.

```sh
python -m unittest discover -s scripts/assets -p 'test_interior_intake.py' -v
```

The command is a batch runner. A host scheduler may invoke it against the same
private input/output directories, but installing such a scheduler or an upload
event trigger is a separate operation. Chat attachments do not automatically
become files on a GitHub Actions runner.
