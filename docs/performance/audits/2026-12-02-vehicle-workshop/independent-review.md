# Independent implementation review

The review found no blocking defect in the Vehicle performance changes.

- Portrait cancellation retains a shared job while another consumer still needs
  it. Obsolete queued requests are skipped. An already-started GLB request may
  still finish; cancellation is checked after parsing and before renderer/PMREM
  construction, and parsed resources are disposed. This is not a claim that
  in-flight network or decoder work is interrupted.
- An explicit portrait appearance avoids the redundant draft subscription.
  Undefined appearance still reads the player's saved/draft style; null still
  represents an unknown peer's factory appearance.
- The retained vehicle preview uses a stable Suspense boundary and model-keyed
  readiness callbacks. Character panel availability is matched to the requested
  vehicle, so the retained previous car cannot grant the new selection its
  panels.
- Vehicle and platform lighting wraps the existing owned-material shader hooks
  and program-cache keys before scene attachment. The default room mode keeps
  the existing vehicle paint and dashboard behavior and does not add the
  character-specific brightness multiplier. Shared source materials are not
  modified.

An independent run of the following targeted tests passed **4/4**:

```sh
cd frontend
node --test tests/garage-vehicle-lighting.test.mjs tests/garage-vehicle-paint.test.mjs
```

The changed delayed-selection assertion correctly expects the last painted car
to remain while the next car loads. The AE86 paint test now compares opacity
before and after garage calibration, after shared model preparation has already
repaired the glass. It separately checks that the original authored material
remains unchanged. Production glass handling was not changed by this task.

## Unrelated baseline failure

The broader test selection encountered this existing test failure:

```text
tests/vehicle-editor.test.mjs
world editor uses the selected shared environment and retains independent drafts
TypeError: Cannot read properties of null (reading 'map_id')
```

The first assertion reads `builder.getState().doc.map_id` after
`loadStandaloneBuilder()` returns with `doc` still null.

The same failure was independently reproduced against
`1212bc1c1cf588c7563450c7d26ae4777d6f2bcf`. The test body came from that commit,
and a Vite pre-transform loaded all `frontend/src` code from a `git archive` of
that commit. The current dependency installation, Vite configuration and
unchanged map fixtures were retained. The only harness adjustments were absolute
paths for imports/map fixtures and disabling dependency discovery, HMR and file
watching. The baseline test exited with status 1 at the same first assertion.
This failure is outside the Main → Vehicle route and predates these changes.

## Measurement review

The route audit reports UI commits, store writes and portrait-generation
requests, with a synthetic portrait-render boundary. It does not claim real
vehicle GPU performance.

The actual BRZ lighting fixture reports exact pixel parity for six paint and
dashboard combinations. Its warmed alternating timings are software-renderer
render-plus-readback measurements. Its sequential first-draw and material
preparation measurements explicitly include shared-resource/JIT warming and
must not be presented as cold-load improvements. The local asset-load measurement
includes the BRZ and garage requests together and is not a staging download
measurement. Physical-device and complete-menu frame-rate validation remains
separate.
