# Quest flow pipeline

Status: proposed general implementation contract, December 1, 2026, with the focused [First Delivery](FIRST_DELIVERY.md) adapter now implementing one shared job, NPC turn and one-time AvenBits receipt. The general authoring schema, wider economy and complete campaign remain planned.

Read [World Design](WORLD_DESIGN.md) for shared-world rules, [Story and Progression](STORY_PROGRESSION.md) for Borrowed Keys, [Character Creation](CHARACTER_CREATION_PLAN.md) for career entry, and [World Roadmap](WORLD_ROADMAP.md) for delivery order. Borrowed Keys is the vanilla campaign. Future expansions extend the same career and pipeline.

For repeatable shifts, career ladders, and optional work or hobby sidequests, use the [careers and jobs pipeline](CAREER_AND_JOBS_PIPELINE.md) alongside the shared quest rules below.

## Current boundary

The [staging guide](STAGING_OPEN_WORLD.md) documents shared Harbor Gate admission, vehicle/on-foot continuity, editable roads, and transport-layer checks. Timed races, multiplayer traffic, passenger trolley service, and home ownership remain future work at the inspected baseline, `f69272f79491e07dbc1e5a1006819ee79676b474`.

The existing [mission store](../frontend/src/store/missions/README.md) presents confirmed bulletins; it does not own mission logic or rewards. The [social guide](../frontend/src/game/social/README.md) describes a local relationship book and server persistence as the next step. Preserve contact IDs `inez`, `dev`, `ren`, and `sol`. The [continuation handoff](PERSONAL_HANDOFF.md) also distinguishes local tactical previews from authorized multiplayer events.

## Shared play is the default

Quest travel, collection, work, ordinary conversations, and NPC romance happen in the living shared world. Other players remain present. Someone can reach an objective first, consume its current opportunity, interrupt an encounter through its permitted rules, or occupy an NPC. Waiting for a normal respawn is a valid outcome.

Choose audience **per step**, not per entire quest. An omitted audience means `shared`. A private dialogue panel, personal quest journal, or character-specific relationship history does not require a separate world. Do not silently duplicate a contested object for every participant.

An instanced step must name its reason, admission conditions, participants, world state, completion boundary, and return destination. Examples include replaying an origin in a historical city state or a pivotal authored scene incompatible with the present world. A race needs a phase only when its required course state cannot coexist with shared play. Ordinary inconvenience, NPC popularity, romance, and losing a claim are insufficient reasons. Release the phase at the earliest valid boundary and return to shared play.

## Tunnel discovery and guild access

**Design direction · December 27, 2026.** These are future quests in the shared San Diego–Baja world. The first test is a service call at the Point Loma motor pool. A mechanic can get there to fix a crew van, a musician to soundcheck for the night shift, and a friend simply to see the place.

### One career can find every shared destination

For each tunnel destination selected for discovery, give **every main career at least one service quest on site**. A character follows one career line. The [career service table](CAREER_AND_JOBS_PIPELINE.md#service-calls-at-shared-tunnel-destinations) gives alternate ways in. A side gig, a guild, a host and an expansion purchase are all optional. Leave room for secrets beyond these shared stops.

1. **Offer the work.** A contact gives a reason to go and a way in on the first visit. The Act 1 family garage delivery in *Three Stripes* is one possible introduction. A different employer can issue a work pass for the same door. Never require a prior discovery to obtain that pass.
2. **Reach the actual site.** Use the same destination ID and service area across variants. Check arrival on the correct underground level, including the walk from parking. Give oversized vehicles a surface handoff. A drive across the hill above the room earns nothing.
3. **Do the service.** Confirm the specific action at the worksite and the handoff to its crew. A prior visitor can go straight to the job. A busy station offers a wait or retry. Keep clues, directions and the current objective in Mission Log.
4. **Return independently.** The proposed pilot awards the worker a reusable route pass after service. Show the shortcut on that character’s GPS once the route has been traveled and its return path validated. Keep the physical exit available throughout.

Record **place visited** once per character and destination, **service completed** against the authorized job attempt, and **access** against the door’s current rules. A visit can precede the job. A second introduction or reconnect cannot repeat a discovery reward. Repeat shifts can still pay under their own receipts. A work pass never opens a private guild room.

### Guests and guild clubhouses

Let someone with access invite friends on foot, as passengers or in a convoy, even with no active quest. A host can show friends the view, meet up or explore. At the gate the server checks each person against the venue’s rules. A shareable code can admit a visitor where allowed. A keycard checks the holder’s current permissions for that guild and room. Keep visit history when access expires.

| Space | Admission | What a visit allows |
| --- | --- | --- |
| Public tunnel and emergency refuge | Always available independently of quests and guilds | Stop, use the call box, meet up or leave safely |
| Restricted service corridor | Work pass, earned access or a permitted guest visit | Explore together. Only eligible participants who do the work earn job credit |
| Open club | Walk-in social lobby and open enrollment | Attend an open meet without joining. Joining grants that guild’s member privileges |
| Closed club | Invitation or approval to join. Hosts can admit visitors to designated spaces only if club rules allow | A hosted visit ends without enrolling the guest or copying the host’s card |
| Underground meeting room | Membership in the specific guild that controls the room | Members can meet privately, even when several clubs share a building |

Give each guild a shared home in the world. A street entrance and common parking can serve several clubs. Separate basement doors keep their meeting rooms distinct. A member of two guilds can use both authorized doors with one card. Leaving one guild removes only its permissions. Recheck access after a host disconnects, a pass expires or a member leaves. Always allow a safe way out, including after reconnect.

**Open decision — membership limit.** Support involvement in multiple guilds independently of career choice. Compare a small active-membership cap with more flexible enrollment before choosing a number or enforcement rule. Visits and pending invitations should use no membership slots. A limit must never force an automatic resignation.

### Optional world events

**Outbreak** is the preferred first world-event concept for this map. A fictional pandemic changes familiar places. A family garage becomes a supply stop, a crew requests a rescue convoy, and a tunnel refuge receives evacuees. Give careers different work at those same sites. Preserve ordinary discovery and access outside the event. Define closure warnings, alternate routes, shared event state, recovery and restoration before activating a district.

Keep an ordinary pump room, a staffed research station and a secret passage distinct even when their shutters look alike. Emergency signs stay reliable. Zombies, overgrown districts with plant creatures, werewolves, deep-sea encounters and blackouts are ideas for later review. Event scope, release order and packaging remain open.

## Authoring and delivery sequence

### 1. Brief: experience, stakes, and world consequence

Write a short brief containing the character's purpose, player verbs, location, prerequisites, success outcomes, interruption rules, and rewards. State what another nearby player can see or change. Separate personal history from shared consequences: helping Inez can update a character's rapport while the parts delivery visibly changes a shared shipment.

Specify scarcity deliberately. A finite pickup, a public race place, and a conversation slot need different policies. Identify a recoverable path for ordinary failure without promising immediate access. Distinguish repeatable work from a one-time story milestone before attaching money.

### 2. Stable IDs and a reachable graph

Assign namespaced quest and step IDs, a definition revision, and explicit edges for success, waiting, failure, and retry. Labels and localization may change without changing saved IDs. Every mandatory step needs a reachable next step or a documented wait/recovery condition. No edge may depend on a client notification being displayed.

Use a server-issued attempt ID for each actual run. Keep a reward entitlement ID stable across definition edits so increasing a content revision cannot regrant the starter or story purse. Repeatable contracts get new authorized attempts; replaying a completed origin is practice, except for a still-unearned first-win entitlement.

### 3. Bind to the published world

Each spatial step names a world template, stable placement anchor, transport layer, approach, and admitted map revision. Store destinations as anchors, not camera coordinates. A bridge over a road is not a junction; a trolley platform is not a valid road-car arrival.

Publishing must validate the anchor, lane reachability, clearance, support, and relevant collider revision together. A mission attempt uses an admitted compatible revision. An edit that removes a destination or closes the only bridge blocks new admissions until a reviewed route or migration exists. Existing attempts either finish on their compatible revision or resume at a documented safe checkpoint. Never teleport through missing geometry to conceal an invalid map.

### 4. Declare claims, respawns, occupancy, and credit

| Resource | Required authoring decision |
| --- | --- |
| Finite objective | Eligibility, first-valid-action arbitration, claim duration, interruption/release events, and spawn generation |
| Respawning target | Authoritative respawn rule, visible availability, and behavior when a claimant disconnects or abandons |
| Shared NPC | Capacity, current activity, interruptible points, conversation release conditions, and schedule |
| Party objective | Eligible recipients, required participation, per-recipient or split reward budget, membership snapshot point, and late-join behavior |

The server resolves simultaneous requests once. A short claim lease coordinates a particular interaction; it is not permanent ownership of an NPC or protection against every authored interruption. Every renewal requires an eligible active interaction. Repeated clicking cannot hold a resource indefinitely. Contention returns a reason such as “Another driver collected this shipment” and the next known availability, not a fake completion.

Respawns continue as shared world time passes. Character story urgency does not advance while the player is offline. Schedule availability changes on the server and push them to subscribers; do not spin client polling loops or require a player to watch a countdown. They may leave, do something else, and return. Lost claims do not reserve the next spawn automatically.

NPC presence and occupancy are shared; rapport and authored relationship history remain per character. A date uses the same physical NPC and public location. Publish only the nearby action/animation needed for shared presence; private dialogue and relationship values have their intended audience. Globally exclusive NPC commitments require a separate explicit policy, not an assumption derived from occupancy or an existing local romance flag. Begin the shared-romance pilot with an appropriate existing contact and a short authored encounter.

For parties, decide recipients when the claim or encounter starts and verify contribution at completion. A join after the decisive event grants no retroactive reward. An eligible member who disconnects after contributing can receive a durably recorded outcome; reconnecting must not replay the action. Helpers at a different chapter can participate where authored, without silently advancing their own story. Party leadership never overwrites another member's choices or relationship.

### 5. Commit outcomes and rewards atomically

Extend the existing account/character database. Quest state, attempts, relationship milestones, ownership, and the proposed wider AvenBits ledger belong to the same persistent career. Preserve existing Credits, balances, cosmetic prices, save IDs, and current 3v3 Tank/DPS/Support kits. First Delivery pays **500 AvenBits (AVB)** through the existing career balance and one-time receipt; the broader economy and ownership transactions remain planned.

AvenBits is the player-facing name of the balance previously labelled Cash. Preserve existing serialized `cash` fields and all numeric amounts, receipt IDs and uniqueness rules at 1:1. The rename must not create a second wallet, convert match Credits or replay an earned reward. Display AVB for rewards and eventual prices. [The economy section](STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits) owns the Bitcoin-inspired identity and progression targets.

The server validates actor identity, eligibility, attempt, step, claim, world/phase, map revision, spawn generation, and authoritative completion evidence. In one database transaction it checks the unique reward key, advances the durable step, applies inventory/AvenBits/relationship changes, consumes the entitlement, and records an outcome for publication. A retried command returns the recorded result. A crash after commit but before notification cannot produce a second grant.

For a one-time reward, uniqueness follows the career and entitlement, not a particular phase or room. For repeatable work, uniqueness includes the server-issued contract attempt. Consume each shared event and spawn generation once, durably recording its authorized recipients. Grant every eligible career at most once using a recipient-specific idempotency key. Commit the recipient outcomes together, or persist the complete recipient set with recoverable grant records before publishing the result. An explicitly authored party or helper outcome may derive from the same shared event; a later joiner or copied identifier cannot create a new entitlement. Reject reuse by an ineligible career or incompatible step, revision, respawn generation, or phase. Never trust a client-supplied balance, win, timestamp, or “quest complete” message.

Use durable outcome records to reconcile a restart with the live resource state before reopening the resource. A database rollback leaves no reward or completed step. A rolled-forward outcome must not leave the same pickup claimable again. Relationship migration needs an explicit policy; do not accept arbitrary locally edited rapport as authoritative currency or quest eligibility.

[Future AVB store bundles](STORY_PROGRESSION.md#future-avenbits-store-bundles) extend this same authority boundary. A later purchase flow must validate the provider's payment result, bind the intended account/career, and atomically save a unique purchase receipt, grant provenance and the balance change. Retried notifications and refund reconciliation need durable idempotency. Bundle amounts, prices, checkout and the purchase ledger remain future work; a displayed bundle or client receipt is not a grant.

### 6. Present confirmed progress

Follow [Quest presentation](QUEST_PRESENTATION.md) for the designated dialogue, mission, phone/app and map surfaces. Keep the exact **Mission Log** label and the compact option; expanded quest details, work texts and voicemail should use the shared foreground owner and occupy approximately 50–80% of the visible game viewport. Do not grow the temporary Harbor cards into a second permanent quest HUD. Uri defaults to text/voicemail and answers live calls only for close friends; that eligibility needs an authored authority contract before implementation.

Adapt confirmed events to the existing mission-radio API with stable event IDs. Display the current objective, relevant world availability, and one next action. `Waiting`, `Retry`, and `Route unavailable` are different states. Offer navigation away and a notification when useful; do not fill the driving screen with retry prompts.

Reuse the shared phone/controller interaction language and focus behavior. Nearby players see coherent actor and object states, while each journal shows its owner's progress. A visual replay, subtitle, thought bubble, or local tactical preview never authorizes a reward. Keep fuel/heat and immediate driving information above quest chatter.

### 7. Exercise multiplayer outcomes

Verify contention, progression, persistence, audience, and phase return together using the walkthroughs below. Single-player success is insufficient evidence for a shared quest. Include two independent characters, different chapter states, a late join, a disconnect, and a retry at the transaction boundary. Record the admitted map and content revisions with the result.

### 8. Roll out a small complete loop

Start with one shared job and one NPC encounter, then connect the opening chapter. Release a bounded catalog to staging and observe completion, wait duration, abandonment, claim expiry, duplicate-request handling, transaction failures, and return failures. Measure server tick time, network traffic, and phone frame time separately. Publish observed results and remaining gaps; documentation alone is not a passing gameplay test.

## Illustrative declarative contract

This is a **proposed authoring shape**, not a shipped schema or runnable configuration. Anchor names, revision token, timings, and reward are illustrative. A validator would resolve references against the published world and content catalog.

```json
{
  "questId": "borrowed_keys.q04",
  "definitionRevision": 1,
  "scope": "character_career",
  "defaultAudience": "shared",
  "steps": [
    {
      "id": "collect",
      "world": {
        "template": "harbor_gate",
        "revision": "published-revision-token",
        "anchor": "inez.shipment",
        "layer": "ground_road"
      },
      "claim": {
        "policy": "first_valid_action",
        "leaseSeconds": 20,
        "requireSpawnGeneration": true
      },
      "respawn": { "afterConsumedSeconds": 60 },
      "partyCredit": "eligible_active_members_at_claim",
      "onUnavailable": "wait_for_next_spawn",
      "onConfirmed": "deliver"
    },
    {
      "id": "deliver",
      "anchor": "inez.delivery_desk",
      "npcId": "inez",
      "occupancy": "one_active_exchange",
      "rewardEntitlement": "borrowed_keys.q04.first_delivery",
      "reward": { "cash": 500 },
      "onConfirmed": "complete"
    }
  ]
}
```

The example's `"cash": 500` retains the compatible serialized field name and means **500 AVB**; it does not introduce a separate currency. The delivery inherits the admitted world binding unless explicitly replaced. The server records cargo provenance and eligible party members when collection succeeds; the example's party label still requires an authored participation rule. The 60-second respawn is normal shared time, not an exclusive reservation for the waiting character. The repeatable job unlocked afterward has its own definition and issued contracts.

An exceptional step overrides `audience` to `phase` and supplies `instanceReason`, `requiredWorldState`, `admissionPolicy`, `returnAnchor`, and `returnPolicy`. Validation rejects that override without a concrete reason. Returning to the shared room is part of completing the step, not an unrelated menu operation.

## Runtime states and transfer recovery

| State | Meaning and exit |
| --- | --- |
| Available | Prerequisites met; accept to create an attempt |
| Active | Server is evaluating the current step |
| Waiting | Target consumed, NPC occupied, or scheduled opportunity absent; resume when eligible and available |
| Blocked | Missing prerequisite or incompatible published route; identify the remedy and preserve progress |
| Retryable | This attempt failed or was interrupted; restart from its documented checkpoint with a new action/attempt identity as appropriate |
| Completed | Outcome and entitlements committed; repeat requests return the recorded result |

Waiting and blocking must not consume an unearned reward. An authored loss may complete a branch without winning its prize. Distinguish abandoning an attempt from deleting a career. Persist checkpoints, and release claims/occupancy after their stated reconnect grace; an offline character does not monopolize a public NPC.

For a necessary phase, snapshot each consenting participant's admitted state and safe shared return anchor. Validate chapter compatibility; offer helpers a clearly described role instead of assuming everyone shares the leader's timeline. No forced transfer of uninvolved party members. Reserve destination capacity before transfer, track one active simulation membership, and persist a transfer ID. Reconnecting restores the recorded side of that transfer. If the old room is unavailable, admit an appropriate shared room and safe anchor with the same character and vehicle; never duplicate the actor or lose possessions. If all suitable destinations are full, retain a recoverable transfer-wait state. Reject phase completion events in shared-world attempts and vice versa.

## Acceptance walkthroughs

**One site, different jobs.** Two characters with different main careers and no side gigs or guilds independently reach the same motor pool. One previously rode in as a guest. Both finish their own service, earn one discovery each and can return. Retry a receipt after disconnect and approach from the road above. Check for duplicate grants and false arrivals.

**A social visit without a job.** Bring a passenger and a second car through a permitted door. Verify the visitors can interact without receiving the host's quest progress or permanent pass. Try an open meet, a denied closed-club visit and two guild doors in one building. Remove one membership, disconnect the host and reconnect inside. The other membership and a usable exit survive.

**A and B compete, then return.** Both accept the first delivery in the same Harbor Gate room. A claims the current shipment first; B sees it consumed and enters Waiting. A receives only the eligible outcome. B leaves for another activity, returns after the normal respawn, and claims the new generation. Disconnect A at delivery commit, retry the completion, and submit A's old collection event through B: balances and outcomes remain correct, with no extra grant.

**Shared romance and interruption.** A reaches an authored conversation/date with Sol in the public harbor. B sees both actors and approaches while the NPC is occupied. Verify the documented wait/interruption behavior without creating an invisible private copy. A can resume or reschedule after interruption. B's later conversation updates B's history only; neither player receives the other's private dialogue or relationship values. Reconnecting preserves earned milestones and releases abandoned occupancy.

**Necessary phase and return.** A requests an origin replay whose historical world state requires a phase; B is at another chapter. Explain B's helper eligibility and obtain each admission choice. The phase cannot reissue either starter or consume a shared shipment. Reconnect during admission and return, fill the original room, and invalidate the old return placement in a candidate map revision. Each character returns to an admitted safe shared location with preserved identity, possessions, and independent story progress.

## First implementation milestone

The first runtime slice is [First Delivery](FIRST_DELIVERY.md): a stationary public Inez, editable shop/quay anchors, a server-arbitrated finite shipment, a real 60-second respawn and a one-time 500 AVB receipt in the existing career progression. It uses a focused command family; the illustrative declarative schema above remains a design for later generalization. Its personal recipient rule does not implement the example's proposed party-credit behavior.

Implement Q04's shared shipment and delivery before expanding the campaign: authoritative attempt, first claim, normal respawn, NPC occupancy, one-time AvenBits grant, reconnect, and two-player proof. Add the shared Sol encounter to verify the same pipeline supports social life.

Then connect Q01–Q05: Nico's opportunity and the existing garage departure; an authoritative rookie race with retries/restoration; a route-correct, once-only starter handover; Inez's paid work; and a reciprocal shared conversation. Start Q02 as a scheduled public novice heat, with consistent event rules for difficulty/assists and a next-heat retry. The existing private garage remains the established personal room, while the departure arrives in the shared harbor. Review any proposed race phase separately from its public approach and aftermath. Preserve immediate 3v3 entry and its road starter entitlement.

After these loops pass, add authored interruptions, wider parties, and one justified phase-and-return pilot. Only then expand into later Borrowed Keys acts, more transport layers, housing, and new cities. Keep each implementation PR small, preserve the prior compatible catalog for rollback, and never roll back a save or reward ledger to reverse a content deployment.
