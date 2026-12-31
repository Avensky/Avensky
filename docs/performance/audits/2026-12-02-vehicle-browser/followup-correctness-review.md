# Follow-up review: preview readiness and recoverable failures

## Scope and result

This review compared the Vehicle browser patch against
`cb7b6a91063c0635165e7f2ad8aa092d750470ad`, then checked the same changes after
rebasing onto `0e920883adbffb87553ac01c5e2322ae747af810`. The later base changes
garage speech and localization. It does not supply the Vehicle browser work.

The review found one recoverable failure-path defect and fixed it before the
focused merge. A later emitted-bundle finding also prompted the optional-module
boundary correction recorded below. No unresolved blocker was found in the inspected staged loading,
readiness, ownership, or UI recovery paths. This is source and controlled
regression evidence; it is not a physical-device performance measurement.

## Fixed: a failed detailed request disabled a retained exterior

`MissingVehicle` records a failed full-model request in `vehicleResult`. The
lightweight fleet exterior remains mounted during that failure, as intended.
Returning to the chooser removes the error surface but does not recreate the
exterior. Its `onSettled` effect therefore does not run again. The old platform
and camera conditions continued to interpret the failed detailed request as an
unavailable stage, disabling idle rotation and bounds-aware framing despite a
visible, painted exterior.

`VehiclePreview` now computes `stageReady` separately from the detailed request
result. A matching, published fleet exterior keeps the stage ready. The check
still requires the current selection and settled model to match, and retains
the old full-model paint gate and non-workshop behavior. Both turntable rotation
and bounds-aware camera framing use that condition. The failed request remains
failed, so its loading label does not reappear.

The existing loading fixture now exposes the `PreviewTurntable` spin prop. The
failure regression enables motion, verifies the painted exterior can rotate,
rejects the detailed asset, and returns to the chooser. It checks the same
exterior object, unavailable detailed capabilities, absent loading/error
surfaces, and enabled turntable rotation.

Executed from `frontend`:

```sh
node --test tests/vehicle-browser-loading.test.mjs
```

- Before the source fix: the added Back/rotation assertion failed with
  `false !== true`, reproducing the defect. Node reports the failed nested case
  and its enclosing test separately; this was one defect.
- After the fix: **11 tests passed, zero failed**, exit status 0.
- Camera gating was inspected at the shared `stageReady` condition; this test
  does not render or visually certify the resulting camera frame.
- Both before/after request audit reports were regenerated with the updated
  fixture. The change does not alter the six-choice asset/request budget.

Implementation hashes at the readiness-fix checkpoint (the later module-boundary
pass below updates the shared fixture and test):

| File | SHA-256 |
| --- | --- |
| `frontend/src/game/preview/VehiclePreview.tsx` | `4da9965e04820d2652208e34e612e890c656b016c2dc698c3783c1485a9ef4e2` |
| `frontend/tests/helpers/vehicle-browser-fixture.mjs` | `be5c0fc9203df7c258ef8055b29734c9bc5379314962e27c10bfabceaa2d128e` |
| `frontend/tests/vehicle-browser-loading.test.mjs` | `c3e040344bed52977c4d161f49cc2a61137368716c7dac419259c6977a8d5892` |

## Other reviewed contracts

| Contract | Evidence |
| --- | --- |
| Browse → Customize → Back | Staged detail starts only when browsing ends, and completed detail remains mounted on Back for the same vehicle. The keyed outer boundary prevents a late response from replacing another selection. |
| Lightweight capability isolation | Staged lightweight mounting clears old detailed controls. Matching model identities guard both detailed availability and reference dismissal. |
| Appearance and ownership | The fleet instance owns cloned materials; geometry and textures stay shared. The patch leaves career/profile IDs, save ownership and the explicit Set main hold unchanged. Existing focused tests check owner and saved main identity. |
| Unavailable optional art | Only installed near art is requested. Unsupported or failed optional exteriors keep a cached reference and cannot automatically request a full model. |
| Lazy Character controls | Local Suspense and the error boundary preserve the surrounding garage and Back action. Retry creates a fresh lazy attempt. A completed import cannot reopen a view the player left. |
| Reachable controls | Retry targets the actual `div[role=button]` with at least 44 × 44 CSS pixels and enabled pointer events. Reference-only previews remove misleading 3D zoom while retaining Hide interface. The separate browser audit records viewport/click checks. |

## Fixed: optional fleet code entered Main's static module closure

The root task's complete emitted-bundle comparison found that the static
`FleetVehiclePreview` import introduced the fleet loader and embedded seed
payload into Main's static import closure. That result required a correction
despite the much smaller vehicle asset requests. The final byte comparison is
recorded separately by the bundle audit; this source review does not substitute
its own payload estimate.

`StagedVehiclePreviewModel` now loads the optional fleet preview with
`React.lazy`. A scoped Suspense boundary immediately shows
`VehicleReferencePreview` while that module is pending, and a local
`AssetBoundary` retains the same reference if it fails. Explicit detail loading
remains a separate sibling: Customize can finish while the optional module is
still pending or after it has failed. The same keyed selection boundary and
completed-detail lifetime remain in place. This does not make the full editable
model module lazy or remove Main's existing on-demand parked-car loading.

The two new controlled module tests check:

- A pending module settles the reference without a vehicle request; changing
  from BRZ to AE86 and opening Customize loads only AE86 full detail. After the
  real optional module finishes importing, it cannot downgrade the detailed
  object, request the obsolete BRZ, or replace the canvas scene.
- A rejected optional module keeps the reference and does not trigger the
  full-model error surface or an automatic fallback download. Explicit
  Customize still loads and retains full detail on Back in the same scene.

The fixture waits for the actual dynamic import to finish, not only for its
artificial delay gate to open. The existing Heroes loading fixture was adapted
to mock the dynamic import at the same module boundary.

Executed from `frontend`, serially:

```sh
node --test --test-concurrency=1 tests/heroes-vehicle-loading.test.mjs tests/vehicle-browser-loading.test.mjs
```

Result: **21 tests passed, zero failed**, comprising eight Heroes routing tests
and thirteen browser-loading tests. Both request traces were refreshed again
with matching harness/fixture hashes. The unchanged asset budget remains a
request/file-size result, not a startup-time or frame-rate measurement.

| File | SHA-256 after optional-module correction |
| --- | --- |
| `frontend/src/game/preview/StagedVehiclePreviewModel.tsx` | `e78394c23c6798d6e6852af564852e62d6fa155fbdaf0d629f6ee0bcb754ea50` |
| `frontend/tests/helpers/vehicle-browser-fixture.mjs` | `4ded0e451daa0d9774f31f3ed0c9a30551704863956476fdf52ed71eaee8d001` |
| `frontend/tests/vehicle-browser-loading.test.mjs` | `c8946ede67bbc610a7d1c5d75fa21aa511d7440ed5ee7c6b917018df679c6403` |
| `frontend/tests/heroes-vehicle-loading.test.mjs` | `bfd351dd5a816c7e3339a52cb23efcde8bfafc1dcdf7f3637fe2b488385540ba` |

## Historical character-suite caveats

The previously executed 69-test focused regression log was inspected and reports
69 passes. That result must not be described as the entire historical character
suite passing. The separately isolated `character-page.test.mjs` cases recorded
four passes and four failures. Archived baseline logs reproduce the exact
assertions for cases 3, 4, and 6: primary focus, a retired Details target, and
retired local Details readouts. Case 2's baseline process ended in a worker
failure; its complete parity is inconclusive. The new UI test covers the
intentional absence of 3D zoom until a matching preview is ready.

No temporary `character-page-*.audit.mjs` file was present in the checkout during
this review. This follow-up did not alter old assertions, suppress failures, or
rerun the broader suite. Production build, exact-head CI and staging publisher
verification remain the root task's separate gates.
