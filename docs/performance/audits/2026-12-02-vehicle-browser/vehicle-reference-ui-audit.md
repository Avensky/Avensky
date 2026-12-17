# Vehicle reference UI and deferred character controls

## Result

The final Chromium run passed all 21 recorded views: BRZ, Louisiana and Hawaii in both the vehicle chooser and pending Customize, plus the failed-character-module Retry panel, at three viewport sizes. The selected vehicle remains recognizable while its coherent exterior or full model is unavailable. Cached images are labeled **Reference preview** and do not claim to show a newly edited finish.

The run used Chromium 158.0.8127.0 and v24.22.3. HEAD at capture was e04207322ddfd4366df2130dca39fd404b4b4eec; the final caption CSS was a working-tree change. [The captured metadata](vehicle-reference-ui.json) records the exact source and harness SHA-256 values. Screenshots are retained only in the temporary audit output directory, outside the repository.

| View | Dimensions | Chooser and Customize | Retry |
| --- | --- | --- | --- |
| Desktop | 1440 × 900 | All three vehicles passed | 212.66 × 44 px, hittable, successful click |
| Phone portrait | 390 × 844 | All three vehicles passed | 212.66 × 44 px, hittable, successful click |
| Short landscape | 844 × 390 | All three vehicles passed | 212.66 × 44 px, hittable, successful click |

For every chooser view the audit checks visible image size, caption containment on both axes, no intersection with Hide Interface, no overlap with the footer, no horizontal document overflow, and a Customize action at least 44 px high. It then opens Customize through the real control, verifies the image and caption fit its existing preview area, and returns with the real Back control. Retry is tested with browser hit-testing at the button center and an actual pointer click. This is browser viewport emulation with touch capability enabled for small views; it is not a physical-phone performance measurement.

The final run reported **zero page errors** and **zero GLB requests**. The fixture intentionally omits the shared 3D garage, so those results characterize this UI path only; model requests, rendering quality and device latency have separate audits. The real HeroWorkshop and stylesheet are used. Only the character module is deliberately rejected once and replaced with a minimal successful component to inspect the local Retry panel.

## Layout correction found during review

An early phone screenshot showed the caption extending behind Hide Interface. Constraining it by 48 px in total still left a 6 px intersection: the caption ended at x358 and Hide began at x352. The figure margins at this size are 8 px, and a centered width reduction reserves half the reduction on each side.

The final 80 px width reservation puts the phone BRZ caption at x48–342 and Hide at x352–384, leaving **10 px clearance**. All text remains visible and wraps to two lines. The stronger intersection assertion now guards this regression. Customize and Retry retain their 44 px action height.

## Deferred controls and recovery

The focused test file passed **2/2 tests**:

- Opening Vehicle starts no CharacterPage import. A selected car or vessel uses cached reference art until the matching full model or painted exterior is available; another vehicle's availability cannot dismiss it. The reference also remains inside the uncovered Customize preview area while detail is pending. Existing keyboard and controller actions and Set Main semantics are preserved.
- A pending or rejected CharacterPage import leaves the header, Back and shared canvas mounted. Back returns immediately, a late completion does not reopen Character, and Retry starts a fresh lazy import and can recover successfully.

The local alert restores pointer events and sizes the actual GameButton role=button element to 44 px. Browser inspection confirmed that the Retry surface receives the click; programmatic DOM clicks alone would not have caught an inherited pointer-events:none failure.

The existing spatial garage → wardrobe → vehicle chooser → Customize → Back test also passed before the final caption-only adjustment. The broader character suite is validated separately by the root workflow; this report does not claim that the earlier combined worker run completed.

## Reproduce

The portable harness is [audit-vehicle-browse-ui.mjs](../../../../frontend/scripts/audit-vehicle-browse-ui.mjs). It runs Vite and Playwright in the same process, uses repo-relative source paths, creates one fixture with exclusive file creation, and removes its own fixture on exit. Set browser paths for your installed Playwright and Chromium, as with the fleet preview audit.

```sh
cd frontend
node --test tests/vehicle-browse-ui.test.mjs

PLAYWRIGHT_MODULE_PATH=/path/to/playwright/package.json \
CHROMIUM_EXECUTABLE_PATH=/path/to/chromium \
CHROMIUM_ARGS_JSON='[]' \
node scripts/audit-vehicle-browse-ui.mjs \
  --output /tmp/vehicle-browse-ui-views/layout.json \
  --images /tmp/vehicle-browse-ui-views
```

Use `--viewport phone --model brz` to isolate the narrow portrait regression. Chooser bounds and screenshots are written before their assertions, so a failed overlap can be diagnosed without guessing. The final passing run emitted these representative images:

- `/tmp/vehicle-browse-ui-views/desktop-brz.png`
- `/tmp/vehicle-browse-ui-views/phone-brz.png`
- `/tmp/vehicle-browse-ui-views/phone-louisiana-customize.png`
- `/tmp/vehicle-browse-ui-views/landscape-hawaii-rescue-customize.png`
- `/tmp/vehicle-browse-ui-views/phone-retry.png`

The first prototype hit a 30-second page-load timeout while other validation was active. The isolated final harness waits for DOM content, completed successfully and had no remaining timeout. This is recorded as an audit-environment limitation, not a before/after game-latency result.
