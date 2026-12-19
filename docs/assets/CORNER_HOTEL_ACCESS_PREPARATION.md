# Corner Hotel access preparation

The separate Corner Hotel candidate now has a modeled street approach, two
common stairs, the existing Loft entry, a second Loft exit, and all nineteen
independently editable furniture placements. The final private geometry passes
559 structural checks and 82 offline movement/collision checks. The complete
street–mezzanine–second-exit route and its reverse were each walked continuously.

This change prepares a **gated 22-placement scene kit** and matching client/server
private-collision loading. It does not publish the four private objects, activate
the descriptor, or replace any building in an installed map. The public descriptor
remains `ready: false`, and the pending manifest is absent from the active private
asset registry. Native multiplayer, shared-client behavior and physical-device
acceptance remain unverified.

## Private assets and public metadata

| Asset ID | Content | Collision basis |
| --- | --- | --- |
| `corner-hotel-loft-host` | Converted exterior only, with street and Loft openings | Measured converted host triangles |
| `corner-hotel-common-access` | Real street floor, common corridors, two stairs and guards | Authored geometry plus eight stair movement proxies |
| `corner-hotel-loft13-two-exits` | Loft shell with the additional opening | Retained source geometry, altered portal wall and authored movement proxies |

The original host, original `loft13-shell`, and all existing furniture revisions
remain intact. The kit uses these three derivatives plus nineteen furniture
instances backed by thirteen existing Loft assets. It does not need the unused
original one-exit shell. The host/access assets retain the site datum at scale
one; the Loft uses position `[-0.9, 7.205, 9.70806]`, yaw 270 degrees. No smaller
installed Corner Office instance is automatically replaced or stretched.

Purchased triangle arrays are **not embedded in the public catalog**.
`avenlab-server/src/assets/models/corner-hotel-access.json` contains only IDs,
bounds, model revisions, rendering policy and empty `colliders` arrays. A separate
503,008-byte private `corner-hotel-collision.v1.bin` holds the three exact collider
sets. Its SHA-256 is
`4971095224faea0032bfae2026ea3fe5df42f56434c56d101725488a32997373`.
The complete new publication consists of three GLBs plus this collision payload:
**four objects / 14,721,780 bytes**. Exact pending rows are in
`frontend/scripts/pending-corner-hotel-access.json`.

Both loaders verify byte count, SHA-256, format/version, asset IDs, model
revisions, dimensions, finite bounded vertices, triangle indices and geometry
budgets before accepting collision. The client hydrates all three assets only
after the complete payload passes. The native registry does not expose
metadata-only summaries as collision definitions.

## Delivery and placement gates

The client requires an explicitly configured installed release, an activated
descriptor, all sixteen distinct GLBs used by the kit, and the private collision
payload. Generic local URL fallback cannot satisfy that gate. It then verifies
and loads the collision before enabling placement or testing.

The gate covers the curated kit, copies of saved groups, palette choices,
generic placement and duplication, model rendering, portrait requests, and both
sides of asynchronous editor-test preparation. A restored unavailable draft can
be reviewed or removed; the editor reports its missing model pack and prevents
it from appearing usable. Unrelated scene kits remain available. Pure layout
functions can still construct source-safe candidate documents for structural
tests and review.

The server uses `AVENSKY_CORNER_HOTEL_COLLISION_PATH` for an explicit local private
file. Activated staging uses `/data/staging/corner-hotel/<sha256>.bin` and fails
closed if the exact file is absent or invalid. With `ready: false` and no explicit
path, it loads nothing and rejects Corner Hotel model definitions. The public
synthetic test-world binary never loads these purchased files.

`world-delivery-scope.mjs` permits only exact pending URL/digest matches for
unplaced definitions. A saved map still makes every referenced model mandatory;
pending metadata never supplies a saved-world dependency. The collision companion
has its own descriptor, loader and four-object publication verification boundary.
See [the publication procedure](CORNER_HOTEL_PUBLICATION.md).

The shared app inventory records these three entries as `private-catalog` and
`activation-pending`, with the complete sixteen-model and collision dependency
set. Its audit passes with 866 identities, 843 world pieces, 128 garage codes,
six fixtures and nine finishes. These overlapping registration counts include
the three inactive candidates; they do not declare those candidates usable.

## Surface roles and detail selection

Trusted entries opt into `render_roles: "mesh-extras"`. Each mesh's
`avenskyRole` selects `floor`, `walls` or `roof`; an absent or unrecognized value
remains `details`. Upper stair/landing surfaces retain their authored role, and
furniture remains detail. Existing Loft and other model policies stay intact.

All three new building components participate with the nineteen Loft furniture
placements in the existing bounded **48-placement** interior detail selection.
A nearby complete kit fits that budget, as do two complete nearby kits. Low
detail uses verified structural proxies. Camera distance and visual detail do
not remove authoritative collision. This budget is a placement count, not a
claim about 48 whole buildings or measured device frame rate.

## Local geometry evidence

The final furnished candidate has 22 objects, 21 solid objects, 267 colliders and
7,901 collision triangles. The rug remains intentionally nonsolid. The complete
forward and reverse routes each contain 44 waypoint segments; both maintain
100% sampled ground support. The tests use the inspected server capsule
(0.29 m radius, 0.52 m half-segment), 2.45 m/s walking, gravity 14.5 m/s², 60 Hz,
no autostep and 45-degree slope thresholds.

The suite also checks the eight flight guards, ten common landings, thirty-two
stair headroom samples, actual portal/lintel clearance, retained walls and the
mezzanine guard. Removing the installed common-stair movement proxies correctly
blocks both stair ascents. These proxies are part of the private catalog over
real modeled treads; no global floor or test-only ramp is supplied.

Eight degenerate triangles in original shell collider 8 are retained unchanged
and explicitly recorded as an inherited source warning. No new degenerate
triangles were introduced. The new openings, original shell masks and all
nineteen furniture transforms were checked against the final exports.

This is JS Rapier 0.12 geometry evidence. Production uses Rust Rapier 0.22 and
`FIX_INTERNAL_EDGES`; the current local environment has no Cargo or rustc.
The native tests are written and assigned to CI, not claimed locally executed.
No accessibility, structural-engineering or building-code approval is implied.

## Focused verification

Executed client checks:

```sh
cd frontend
node --test tests/corner-hotel-access.test.mjs tests/authored-model-roles.test.mjs tests/world-scene-kits.test.mjs tests/loft-interior-13.test.mjs
node --test --test-concurrency=1 tests/corner-hotel-scene-ui.test.mjs
npm run typecheck
```

Delivery-scope check from the repository root:

```sh
node --test scripts/world-delivery-scope.test.mjs
node scripts/app-item-catalog.mjs --check
node --test frontend/tests/app-item-catalog.test.mjs
```

The tests cover metadata privacy, all nineteen furniture bindings, full-kit
translation/rotation, independent edits/copies, save/reopen, the detail limit,
private byte/geometry validation, every delivery dependency, unavailable kits,
copies and imported drafts, and a complete explicit local-review release.
The actual private 503,008-byte payload also passed the real client decoder.

Remaining acceptance: approved private transfer and full readback of all four
objects; server collision-file provisioning; a focused activation change;
native authoritative walking; physical parcel fitting at full scale; two-client
entry/exit and reconnect checks; and visual/performance review on real devices.
The local pilot adds no passenger lift, basement garage, vehicle entry, upper
floor program, or installed city replacement.
