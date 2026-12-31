# Vehicle route and portrait work

## Scope and baseline

The user-reported route is **Main → Vehicle → Customize**, which opens
`GameUI`'s `GarageWorkshopScene`, `loadGarageWorkshop`, and `HeroWorkshop`.
The personal-room `worldBuilder/garage/GarageEditor` belongs to the **World
Editor** station. Its large editor/catalog dependency from the earlier startup
audit is not evidence of a Vehicle-station bottleneck.

Main already warms the workshop module when Vehicle or Wardrobe receives focus.
The vehicle roster already uses factory or cached portrait images. It does not
start a 3D portrait bake for every card.

The baseline is commit `1212bc1c1cf588c7563450c7d26ae4777d6f2bcf`, before this
performance change. The after result uses the working-tree source hashes in
`vehicle-route-after.json`. Both records use the same harness SHA-256:
`4af4199603acaf0f2d118017b1f9a085b4b786343301a5d816d6895c51cc2016`.

## Measured work

The fixture uses the real `MainMenu`, `HeroWorkshop`, profile store, appearance
store, and save queue. It starts with a factory BRZ, previews six choices,
customizes the BRZ, applies twelve distinct colors and twelve finish changes,
opens Portrait, selects bronze window tint, returns through the roster to Main,
and reopens the saved vehicle and portrait. A stub at the 3D bake boundary
records requests and returns unique synthetic image URLs.

| Scenario | Interactions | Portrait requests before → after | React commits before → after |
| --- | ---: | ---: | ---: |
| Main → Vehicle | 1 | 0 → 0 | 2 → 2 |
| Preview six vehicle choices | 6 | 0 → 0 | 12 → 12 |
| Open factory BRZ customization | 1 | 0 → 0 | 2 → 1 |
| Twelve distinct paint colors | 12 | 12 → 0 | 36 → 12 |
| Twelve finish changes | 12 | 2 → 0 | 26 → 12 |
| Open Portrait | 1 | 0 → 1 | 1 → 2 |
| Choose bronze tint and inspect Portrait | 4 | 1 → 1 | 5 → 5 |
| Back through roster to Main | 2 | 0 → 0 | 6 → 6 |
| Reopen saved vehicle | 2 | 0 → 0 | 3 → 3 |
| Reopen cached portrait | 1 | 0 → 0 | 1 → 1 |

The finish sequence repeats matte, gloss, and satin. Only two additional images
are needed in the baseline because gloss for the final paint color is already
cached. Across this complete sequence, requested portrait bakes fall from
**15 to 2**. The two remaining requests are deliberate Portrait inspections,
including a distinct window-tint appearance.

Paint and finish interactions each produce one draft-store write per edit.
Neither run requests geometry measurements or reattaches ResizeObservers during
those edits. This fixture found no repeated UI layout-measurement work in that
path.

## Why the changes reduce work

The old editor header enabled a new styled portrait after appearance edits.
That small header image could request another GLB/renderer bake while the live
3D car was already showing the edited paint. The header now reuses factory or
ready cached art; the explicit Portrait page owns cold image generation. The
header still subscribes to completed images and displays the current styled
portrait after it is generated there.

An explicit `HeroPortrait` appearance also used to subscribe to the appearance
store it did not read. The workshop first rendered its new appearance and then
published the same draft to the store, making the header render again. Explicit
appearances now skip that redundant draft subscription. Portraits that infer the
player's appearance still follow the store.

Editing paint does not enlarge the vehicle's original GLB. It changes appearance
values and the portrait cache key. A new key can require an image generation;
the same ready key is reusable. This result measures those requests, not the
time to load or render a real vehicle asset.

## Parity checks

Both runs preserve the same active owner and BRZ main vehicle. Back flushes the
pending appearance to the existing profile save path; reopening restores the
exact body color, finish, metallic value, seat value and skin ID. Each run makes
one coalesced profile request, with `make_default: false`.

The header and the explicit default-window portrait resolve to the same cached
image. Bronze window tint receives a different cache key and image. Reopening
that portrait requests no new bake. No 3D canvas is mounted by this UI fixture;
the garage continuity checks cover scene ownership separately.

## Reproduction and limits

Executed from `frontend`:

```sh
node scripts/audit-vehicle-workshop.mjs --baseline 1212bc1 --output /tmp/vehicle-route-before.json
node scripts/audit-vehicle-workshop.mjs --output /tmp/vehicle-route-after.json
```

Both commands completed successfully on Node 24.22.3. The resulting JSON records
were copied alongside this report. The script also passes `node --check`.

This is a JSDOM work-count audit using development React through Vite's SSR
loader. The production React Compiler is not applied. Module imports are warmed
before measurement, and baseline mode restores `frontend/src` while using the
current dependency installation, Vite configuration and shared catalog files.
Window timers advance logically; save-queue timers use the real clock and Back
flushes pending writes. The portrait renderer returns immediately with synthetic
data. These are **request/commit counts**, not measured load times, CPU durations,
native layout, GPU performance, frame rates, or physical-device results.
