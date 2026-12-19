# One world, staging review and road-first delivery

Owner checkpoint: **13 December 2026, America/Los_Angeles**.

## Shared authoring branch · 15 December 2026

While [draft #638](https://github.com/Avensky/Avensky/pull/638) is open,
start new regional map changes from `work/coronado-sweetwater-bay-crossings`.
Use child branches for individual changes and target the shared draft.
It contains the complete `binational_practice` base from main through
`bb51ae8da6b49636cc4b520b43872c07df7bd13b` and both #632 and #634.
Keep the same map and saved identities. The review branch does not select
a live room or supersede a room's saved layout.

Bring source changes from pending branches across individually. Regenerate
the map and navigation against the combined geometry. In particular, check
the #633 dealership driveway against the public tunnel and move the #642
waterfront foundation out of the harbor passage before adopting those sites.
Keep runway and private mall ownership intact. The older baseline and
inventory below document the December 13 checkpoint.

## What we are building

Develop the existing **Avensky · San Diego–Baja** world, including its Logan
area. The owner remembers this as the world where Logan Heights was added.
The current source identifies **Barrio Logan**, with an approach on Logan
Avenue beside Chicano Park. Preserve that existing map and its saved identities.
Do not create a second Logan world or replace the current region with an older
standalone road, trolley, scenery or mall draft.

Authoring drafts are working copies of updates to this shared world. Internal
fixtures and archived experiments remain clearly identified implementation
tools. Their passing tests do not establish a second playable destination or
final acceptance of a feature in the region.

## Verified identity and the remaining live binding

Source baseline: `734b08ea2425db616b4d0e41e6132f7e1406d1a0`.

| Identity | Current source evidence |
| --- | --- |
| Authored map | `binational_practice`, title `San Diego–Baja` |
| Map source | `avenlab-server/src/assets/blocks/binational_practice_colliders.json` |
| Source SHA-256 | `afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9` |
| Source inventory | 2,468 objects; 1,367,744 source bytes |
| Logan geographic reference | `sd-barrio-logan`, Barrio Logan; Logan Avenue beside Chicano Park |
| Existing planning district | `barrio_logan`, Barrio Logan and Port |
| Existing authored anchors | `bin-barrio-approach-0` through `bin-barrio-approach-5`; `bin-sd-barrio-logan-front-0` |
| Numeric staging room | Installation-assigned; not established by this source audit |

The source includes the Barrio Logan approach, commercial frontage and station
platforms. It does not establish a completed Logan Heights neighborhood,
modelled Chicano Park, or the requested player residence.

Before changing the designated main room or accepting a world update, record
the authenticated `regional_world_id`, `main_world_id`, `current_world_id`,
selected room map, and effective saved-document revision. These fields can
differ during compatibility migration. The server can retain a room-specific
authored document ahead of the compiled map. A deployment receipt therefore
does not alone prove that an existing saved room uses the same layout.

Preserve careers, parking, room IDs, source object IDs and existing saved-world
bindings. Do not reinterpret old coordinates under a different map or assign
a new home, spawn, parcel or numeric room from a display name. See
[the migration contract](unified-san-diego-baja-migration.md) and
[physical garages and persistence](persistent-world-garages-and-site-testing.md).

## How the owner reviews work

### Inspect an item without placing it

On **staging**, open **Garage → World Editor → World updates → Inspect items**,
then select a named item. The **Inspect shopping mall** shortcut opens the
existing mall directly. Use Materials, Collision surfaces and the available
cutaway controls for the selected asset. No new draft, placement or world save
is needed for this review.

This is visual model inspection. A collision overlay does not demonstrate
native movement, a working hinge, usable stairs or an occupied store.

### Test the shared world

For final driving, walking and interaction checks, return to the staging Garage
and choose **Enter World**, using the existing server-authorized departure.
Review the installed update in the same shared San Diego–Baja world. A required
destination that is not installed or reachable stays pending; the owner is not
asked to create another world or manually assemble the feature to test it.

The editor's **Test & Save** continues to test an authoring update in an editor
session. Its permissions, saved-world checks and isolated physics safeguard
remain in place. The final acceptance route is the deployed shared world.

### Receipt for a final pass

Record exact code/deployment revision, map/source revision, effective saved
document, room identity, navigation data, asset/collision revisions, route or
item IDs and the evidence type. Native movement/state tests, actual engine
captures, multiplayer/save/reconnect and measured device performance remain
separate from source tests, offline renders and model inspection.

## Geography sequence

1. **Pin the shared-world identity and road candidate.** Reuse current main and
   the actual active road-owner branch. Name the route set being prepared for
   release; retain existing source-only/draft publication holds until their
   established integration gates are met.
2. **Connect the freeways and their elevations.** Finish directed connections,
   missing merge/split and on/off-ramp movements, smooth horizontal and vertical
   transitions, terrain support/cut/fill, bridge/tunnel clearance and correct
   GPS deck selection. Keep lane markings and pavement edges aligned to the
   actual curved surface. Roadside safety barriers are part of this road work;
   do not confuse them with the deferred railroad phase.
3. **Accept the road release on staging.** Drive the named connections in both
   directions where permitted, including stacked crossings and round trips.
   Verify support at seams, clearances, recoverability, two-player consistency
   and reconnect on the same deployed map. Source audits and a single isolated
   fixture do not close this gate.
4. **Expand railroad and trolley tracks after the road gate.** Retain current
   working tracks and checkpoint already claimed bounded tasks. Defer new
   track expansion; reserve grade/clearance needs while roads are shaped.

Streaming, native door preparation and measured asset work may continue in
their owned branches where independent. New destination integration depends
on a continuous route through the accepted road network. The finite 23-center
mall program and its final integrated audit remain unchanged.

Current source-led lanes include road PR #542, transport intake #611, native
residency #626, inactive GE02 fixture #625 and offline asset costs #627. Those
are checkpoint references, not standing permission to merge their future
heads. Re-read their current scope, base, claims, checks and holds. Do not import
#542's older conflicting installed map or reuse historical numeric lane indices
against current main; bind checks to stable road/object IDs and exact revisions.

## Logan home and garage

The requested home site is **Logan Heights**. The existing `barrio_logan`
district identifies the approach to survey. Neither the commercial frontage
beside Chicano Park nor the draft Logan Court houses are the selected lot.
The planned `logan_home` applies to an individual career once ownership is verified.
Keep the shared menu garage and other players' starting points unchanged.

- A house and garage form one property in the shared region.
- A pedestrian door connects the garage and house interior.
- Vehicle doors open onto a driveway connected to a local Logan Heights
  street with a route to the Logan Avenue / Chicano Park approach.
- The existing garage interior art is a reuse candidate. The actual house,
  parcel, heading, driveway grade and doorway clearances still need measured
  selection and native verification.
- Placement follows the connected road/frontage datum. Ownership, home
  assignment, return location, parked vehicle state and door state need
  server-backed persistence and two-player/reconnect evidence.

This registry addition places no geometry and grants no ownership or spawn.
The exact lot, coordinates and heading remain unset. Preserve the existing
menu garage and careers while the physical property is prepared.

## Mobile editor direction

Catalog the actual current tools before replacing the navigation. Organize
mobile access around the owner's task, with fast static visual tool cards,
short labels, a visible active mode and one shared-world context. Keep model
inspection, update editing and final staging play distinct. A catalogue entry
or building name must not imply that its native gameplay is complete.

Several legacy generators still contain standalone Create world paths. Keep
them identified as legacy authoring/reference behavior until an explicit
add-to-current-world conversion is implemented and tested. Renaming an update
does not migrate a save or implement that conversion. A mobile navigation
prototype is design evidence until integrated into the production editor.

The [five-mode mobile contract](mobile-editor-modes.md) organizes Land,
Connect, Build, Furnish and Review below persistent shared-world context. It
records static visual cards, truthful capability labels and the first adapter
milestone so later runs can implement the approved direction incrementally.

## Ownership and continuation

The machine-readable [checkpoint](single-world-staging-checkpoint.json) records
this decision, baseline, claim and open gates. Current release receipts and
successor links belong in [issue #622](https://github.com/Avensky/Avensky/issues/622)
and the relevant focused PR. Existing hourly tasks retain their schedules,
enabled/paused state, active claims and release permissions. This checkpoint
changes the geography priority and review workflow, not those access controls.
