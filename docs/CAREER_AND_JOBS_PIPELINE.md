# Careers, driving jobs, and sidequests

Avensky lets a character build a working life around the Harbor and decide what to do after a shift. Start with a job you can reach, learn the work, earn AvenBits, and qualify for better assignments. Spend your earnings on a project you care about. A doctor, actor, coder, or full-time hauler can all spend their evenings building a race car and taking it to the track.

Every career needs a place to work, a skill the player practices, a bonus that rewards that skill, and a person or crew who can invite them into the next opportunity. Use driving where it belongs in that life. A hauler spends most of a contract in a truck. An actor drives to set, then plays the scene. Everyday travel and optional off-hours drives connect both characters to the same world.

```mermaid
flowchart LR
    A[Find a shift in Jobs] --> B[Travel to the worksite]
    B --> C[Drive, operate equipment, or perform the job]
    C --> D[Earn AvenBits and career progress]
    D --> E[Qualify for more responsibility]
    E --> A
    D --> F[Clock out and pursue a personal goal]
    F --> G[Work on a car, meet the club, or drive a practice lap]
```

## What players can do in staging

| Field | Work loop | Career ladder |
| --- | --- | --- |
| Hauling | In Harbor Flight & Marina, use the excavator to load the Tatra, drive it to the Aggregate Yard, and tip the dirt into the assigned bay. | Yard Trainee → Haul Driver → Lead Hauler. Two completed orders unlock Bulk Fill Order and five unlock Priority Aggregate. Valid loads pay as they arrive. |
| Freight | In Harbor Loop, use Dispatch to load a Sierra, haul cargo or a recovery flatbed, then approach and park at the receiving point. | Dispatch Trainee → Route Driver → Logistics Lead at 0, 3, and 10 jobs. The board tracks rank and opens Dispatch. Freight offers follow the existing Dispatch rules. |
| Ride Share | In an eligible Harbor Loop room, start a shift, collect passengers, and stop at their destination to complete a fare. | New Driver → Local Driver → Preferred Driver at 0, 3, and 10 jobs. The board tracks rank and opens Ride Share. Fares follow the existing Ride Share rules. |

The **Phone → Jobs** board uses the active character's AvenBits balance and field progress. [Marina Fill Run playtest](STAGING_OPEN_WORLD.md#marina-fill-run-at-harbor-flight--marina), [Freight and Ride Share walkthroughs](HARBOR_DISPATCH.md), [Jobs board and ranks](../frontend/src/game/hub/jobsModel.ts).

## Harbor Driving Club pilot

In **Harbor Flight & Marina**, open **Phone → Jobs → Careers**. Use a road car or start without one to receive a session-only BRZ. The board moves the car to the temporary test apron. Follow each mint checkpoint in order. After the first diagnostic lap, stop and choose **Inspect log**. Apply the appropriate filter, then drive the second lap to verify the fix and earn **45 AVB**. That opens **One More Lap**, a **30 AVB** club introduction available to either side gig or an uncommitted character. Return to South Avenue from the phone when finished.

Each character can confirm one side gig. **Coder** earns a 15 AVB bonus on repeat diagnostics. **Racing** unlocks the repeatable **Club Time Trial** after the club introduction. A valid timed lap pays 70 AVB plus the driver's current Racing bonus. Club Rookie pays +15, Race Driver pays +30 after two timed laps, and Team Driver pays +50 after five. The board records the best lap, the current rank, and the last payment. The completed lap earns the bonus for the rank held when the lap finished, before its result advances that rank.

Only the temporary apron and return placement use today's marina coordinates. The course catalog binds the route to the editable `career-club-apron` placement and the street return to a separate road anchor. Ordered checkpoints and grid positions are local to the apron. When street layouts are approved, bind the route to a new location and replay it for clearance, tire support and legibility. The career, sidequest, and reward rules use stable IDs across route moves. [Course catalog](../avenlab-server/src/assets/staging-career-course.json).

## Daily reasons to return

Daily rewards reset at midnight UTC and are limited per account. A reward goes into the character wallet that earned or claimed it. Alternate characters share daily eligibility. Finishing first is optional. The Daily Club Lap runs on the same temporary course and is open to everyone.

| Daily activity | Reward |
| --- | --- |
| Sign in and claim the daily check-in | 25, 35, 50, 60, 75, 90, then 120 AVB from the seventh consecutive day. Missing a UTC day restarts the streak. |
| Finish the Daily Club Lap | 60 AVB once a day, independent of career and side gig |
| Finish a Casual Team Race or eligible Quickplay match | 50 AVB from the shared casual reward once a day |
| Finish an eligible Competitive match | 90 AVB once a day |

### Casual Team Race

Join **Harbor Flight & Marina**, open **Phone → Jobs → Daily**, and select **Join 3v3** or **Join 5v5** under **Casual Team Race**. Everyone chooses the same size for the heat. Use a parked road car that fits the grid, or arrive without a car to use a session BRZ. Once six or ten drivers have joined, the shared countdown releases the grid. Each team gets one slot per row.

Drive the full checkpoint lap. Finishers earn points by place, from six or ten for first down to one for last in a full finishing field. Drivers who withdraw or miss the finish deadline earn zero points. The higher total wins, with equal scores recorded as a draw. Each completed lap qualifies for the daily casual reward regardless of team result or side gig. A previous Quickplay casual award also counts for the day. The Daily Club Lap and Competitive rewards have separate claims.

To author another venue, add a `team_races` entry keyed by installed map ID in the [course catalog](../avenlab-server/src/assets/staging-career-course.json). Each entry declares `team_sizes`, the race deadline, and the local grid coordinates in alternating team order. The approved shared world supplies the editable course anchor and enough room slots for its largest format. The server and phone both use that map's configuration. Recheck the full grid against the published road geometry whenever an anchor or street moves.

## Proposed career fields

### Main career, one side gig, and hobbies

Each character chooses a main career and has **one side-gig slot** for a second line of paid work. Selecting a side gig fills that slot. Ordinary sidequests are individual stories or favors, and hobbies such as garage builds and practice laps are open to any character. Field bonuses apply to the eligible work for that line.

A doctor with Racing as their side gig can use clinic perks at work and earn racing bonuses at sanctioned events. An actor who chooses Coder as their side gig can use the workshop replay viewer and still build a car or run practice laps. The Racing bonuses come from the Racing line.

### Career ladders and bonuses

Each row pairs a shift with a distinct career bonus and an optional sidequest. Start with one shift, one promotion that changes the work, and one sidequest that gives the player a reason to return to that place. The proposed perks below include additions beyond the current Hauling, Freight, Ride Share, Coder, and Racing pilots.

| Career | First shift and its driving connection | Promotion path and signature bonus | Sidequest |
| --- | --- | --- | --- |
| Racing | Prepare a club car, qualify on a closed course, and finish the event. Later work can include endurance, circuit, or rally events. | Club Rookie → Race Driver → Team Driver. Earn race purse bonuses, entry and practice tire credits, and access to team test sessions. | **One More Lap.** Meet the local club and drive a familiarization lap. |
| Hauling | Load and tip dirt in the designated bay, then return for another load. | Use the existing Hauling ranks. A lead hauler could book a higher-capacity truck for large orders. | **The Yard Is Full.** Bring a short load to a second site while the regular bay is occupied. |
| Freight | Secure a load and reverse into the receiving bay with the Sierra. | Use the existing Freight ranks. A logistics lead could reserve a trailer and take connected deliveries from one manifest. | **The Late Pallet.** Get a replacement shipment to a shop before it closes. |
| Ride Share | Pick up booked riders and stop where they can safely get out. | Use the existing Ride Share ranks. A preferred driver could book recurring groups and qualify for prearranged higher-fare pickups. | **The Last Ride Home.** Pick up a group after its venue closes. |
| Doctor | At the clinic, review fictional case cards, match patients with available services, and hand off a follow-up. Outreach shifts add a drive. | Clinic Resident → Community Physician → Emergency Lead. Unlock a mobile clinic booking and lead a busier shift with a larger team. | **The Last Appointment.** Cover an outreach shift and help get the clinic van back in service. |
| Scientist | Drive to field stations, make environmental readings, then compare results at the lab. | Field Technician → Research Scientist → Project Lead. Unlock survey equipment and choose which field site the crew investigates next. | **The Midnight Reading.** Trace an odd waterfront reading to a failing sensor. |
| Actor | Drive to a set call, rehearse a short scene, and hit dialogue and movement marks. Stunts use a marked closed course. | Extra → Supporting Actor → Lead Actor. Earn audition invitations, a rehearsal slot, and first call for lead roles. | **One More Take.** Help a small crew finish its scene before the set closes. |
| Musician | Load a van, get to soundcheck, then play a short rhythm or timing set. | Local Opener → Headliner → Rockstar. Unlock a touring van and a headliner share of eligible show receipts. | **The Amp Is in the Other Van.** Retrieve the missing amp for the encore. |
| Celebrity | Attend a scheduled appearance, choose how to handle a fan or press interaction, and get to the next booking. | Local Personality → Event Host → Ambassador. Earn invitations to larger events and sponsorship slots for events you host. | **A Favor for the Fans.** Visit the local transport club and host its fundraiser. |
| Coder | At the Tech Yard, replay a faulty vehicle log, match the symptom to a small sandbox test, and take a shop car out to confirm the fix. | Shop Tech → Tools Developer → Tech Lead. Unlock the diagnostic van, a workshop replay viewer, and a reserved test bay. | **It Works on My Machine.** Reproduce a bug that appears on a bumpy test route. |
| Mechanic | Diagnose a workshop car with its gauges and a test drive, then return it after the repair. | Apprentice → Shop Technician → Workshop Lead. Unlock lift time, a restoration bay, and parts discounts on eligible workshop orders. | **The Car at the Back.** Revive an abandoned project car for its owner. |

Clinic cases, field science, interviews, performances, and coding tasks use fictional game systems. Career perks are in-world capabilities, such as permission to book a vehicle, use a workbench, or host an event. Define each perk together with the interaction that makes it valuable.

### Odd jobs

**Wrong Yellow Coupe** · Proposed repossession shift · Freight · `freight.repo.yellow-coupe.v1`

Dispatch sends the driver to collect a yellow coupe in the San Diego–Baja world. Two identical cars are parked together. The dispatcher insists, “It’s the yellow one.” Check the last four characters of the plate on the work order before backing in. The driver can request a second reading if the plate is hidden.

- Reserve one unoccupied NPC vehicle for the shift. A wrong plate, occupied car or player vehicle keeps the hook locked. A missed approach leaves the job open for another try.
- Use the reversing camera to center the lift. Secure both front tires on a compatible car or use the hydraulic rollback for a low car. Deliver it to the marked yard, unload, and pull clear. An owner can call in a last-minute payment and turn the pickup into a release on site.
- Have the server verify the target, assignment, attachment, destination and release. Record a single receipt in Mission Log for a completed delivery or a confirmed call-off. Cancellation and disconnect must release the reservation and leave the car recoverable.
- Before listing the offer in Dispatch, verify a clean run, a look-alike refusal, an interrupted pickup and two drivers claiming the same order. The regional tow controls, equipment checks and yard locations still need staging verification.

## Service calls at shared tunnel destinations

**Proposed pilot.** Choose one main career. Each row gives that character a complete reason to visit the same Point Loma motor pool and do a service there. One row is enough. Keep the existing side-gig slot separate from guild membership. Follow the [shared discovery and access rules](QUEST_PIPELINE.md#tunnel-discovery-and-guild-access).

| Main career | Work order | On-site finish |
| --- | --- | --- |
| Racing | Check a reopened stretch for the club | Run the reserved test section and report a missed marker to the marshal |
| Hauling | Bring fill for a damaged approach | Tip at the surface transfer bay, then walk down and confirm the load with the foreman |
| Freight | Take a replacement starter from the family garage | Deliver the part to the motor pool counter and collect the crew’s signature |
| Ride Share | Bring the relief crew to work | Stop at the marked bay and see the booked crew through check-in |
| Doctor | Cover a mobile clinic visit | Match fictional case cards to follow-up appointments at the crew clinic |
| Scientist | Check a faulty water-level display | Compare the gauge with the station log and flag the faulty reading |
| Actor | Help film a crew orientation | Rehearse and complete a scene at the marked pedestrian exit |
| Musician | Set up the night shift benefit | Complete soundcheck on the workshop stage and hand over to the host |
| Celebrity | Host the crew benefit | Welcome the shift and complete the presentation with its organizer |
| Coder | Fix a dispatch board showing the wrong bay | Replay a sample booking and verify the corrected bay on the board |
| Mechanic | Get the crew van running | Fit the shop’s spare starter and demonstrate a clean start to the driver |

Each shift supplies its own equipment and crew. The mechanic can use shop stock even if no freight player is online. The benefit can run with an NPC host or performer. Friends may join for the visit alone.

For the Coronado boat shed, downtown freight bay, Point Loma motor pool and La Jolla lookout, track coverage by **career × destination**. A cell needs an offer, first-entry permission, a reachable work point, evidence of service and a return route. Flag missing cells before making a destination part of shared discovery. Start by testing Freight and Mechanic separately, then together. The other sites still need their own briefs.

## Build one complete job at a time

### 1. Write the shift and the promotion

Describe the worker, employer, location, first task, and observable result in a few sentences. Decide what the player actually does with the controller or touch screen. Define one entry-level shift with a borrowed vehicle or accessible equipment where relevant. Add one higher-rank contract that changes the work, such as a heavier load, a tighter approach, a wider service area, a choice of venue, or responsibility for a crew.

Tie field rank to completed work and make the next requirement visible on the board. Give each line a signature bonus. Record when the perk unlocks and which events, vehicles, places, or payouts qualify. A Racing purse bonus belongs on an eligible event receipt. A Coder's test bay perk grants a place to work. Make the first paycheck lead somewhere the player can name, such as a shop tool, a repair, or their race-car fund. Compare earnings against the time it takes to travel, perform the job, and recover from a miss. Test how long it takes a new player to reach the first promotion.

### 2. Build the worksite and the route

Lay out the approach, pickup or check-in, work area, destination, and exit in World Builder. Connect them to streets, pedestrian paths, building doors, loading bays, or a closed course as the job requires. Give each work point a stable authored ID and record the admitted map and collision revision. Align signs and navigation with the same destination.

Drive both directions in the real game with the largest supported vehicle and the heaviest planned load. Check turn clearance, surface support, sight lines, trailer swing, safe stopping space, and an accessible exit after the handoff. Walk the route between the parking spot and any interior or passenger interaction. For a road closure or a blocked bay, define an alternate usable approach, a wait with known availability, or a clear return to the Jobs board. [World Builder navigation](WORLD_BUILDER_NAVIGATION.md), [world design](WORLD_DESIGN.md).

### 3. Implement the work and the receipt

Give the server a stable offer ID and a unique attempt ID for each accepted contract. The attempt records the character, job revision, eligible world, and any shared claim or loan. Save the character's side-gig choice on the server and validate the one-slot limit there. Read progress from gameplay. For hauling, that means the load associated with this order physically arrives in its assigned bay. For passenger work, it means the booked riders reach a valid stop. A shift can also prove an appointment, set mark, or completed fictional diagnostic step.

Decide who can occupy each bay, use each vehicle, or work with a particular NPC. Keep ordinary jobs in the shared world and give the waiting player a useful next action. Define what survives a disconnect, a blocked destination, cancellation, or a character switch.

Save pay, job progress, and the receipt together in the existing character career. Use the existing AvenBits wallet. Record any earned bonus on that receipt. On a retry, recover the recorded result so the player receives one payment for the same delivery. For work with partial payments, state what counts as a paid unit and when the overall order counts toward a promotion. [Quest authoring and reward persistence](QUEST_PIPELINE.md).

### 4. Put the next action on the phone

Use **Phone → Jobs** for fields, rank, next promotion, available offers, and the active contract. Show the chosen main career, the single side-gig slot, and what each line's next bonus does. Show the task, where to start, expected pay or payment rate, and any locked requirement before acceptance. For an active job, show one action that matches the current step, such as **Route to pickup**, **Start at the excavator**, or **Return to set**. Keep the latest receipt readable after the player returns to driving.

Use the existing map for destination markers and the mission/radio area for brief updates. Keep detailed work screens in the phone or Mission Log so pedals, instruments, and the road stay visible while driving. Verify 44 × 44 CSS pixel touch targets, safe areas, scrolling, and Back behavior at narrow portrait and short landscape sizes. Check that controller focus returns to the entry point. [Quest presentation](QUEST_PRESENTATION.md).

### 5. Playtest a shift, a mistake, and a return

| Check | Evidence to keep |
| --- | --- |
| Full loop | A signed-in driver accepts a first shift, travels to the worksite, completes it with normal controls, and receives one correct receipt. Include the first-job duration and the actual route. |
| Recovery | Verify a missed approach, a wrong site, a blocked work point, a cancelled shift, and a retry. Confirm the driver gets a useful next step and keeps any pay already committed. |
| Shared play | Use two clients. Verify contention for one resource, who can see the work, who receives the payment, and what happens when a driver leaves and returns. |
| Progression | Unlock the first promotion and verify its bonus on eligible work. Check that another field's job uses that field's perks. Try selecting a second side gig with the slot filled. Sign back in and check receipt, balance, rank, and slot on the same character and a different character on the account. |
| Phone and controller | Record viewport, orientation, input method, focus return, and any controls obstructed by the job overlay. Use a physical phone for a device performance claim. |
| Private staging | Record the build, map revision, offer IDs, route, and verification results. Observe completion time, retries, gate wait time, abandonment, and typical AvenBits earned per session before expanding the field. |

### Worked example from Marina Fill Run

A Yard Trainee accepts the `marina-fill` offer in Harbor Flight & Marina. The player loads the shared Tatra with the excavator, drives from the workshop apron through the east exit, and tips the load at Aggregate Yard Bay A. The first order targets 500 L and pays 200 AVB per 1,000 L. A 550 L unload in Bay A earns 110 AVB and completes that order. An offsite unload earns zero, and the same driver can go back for another load. The character's confirmed wallet, receipt, and job count drive the board.

Once the driver finishes two orders, Bulk Fill Order moves them to Bay B and increases the total to 1,000 L at 275 AVB per 1,000 L. Two 550 L trips earn 151 AVB each. The first advances the order and the second counts it as completed. This gives the player a new approach to learn and a reason to plan another trip. [Marina Fill Run staging guide](STAGING_OPEN_WORLD.md#marina-fill-run-at-harbor-flight--marina).

## Harbor Driving Club story expansion

### Borrowed Keys · Rookie Cup pilot

In **Harbor Flight & Marina → Phone → Jobs → Careers**, select **Join Rookie Cup** with two signed-in
characters. Bring a BRZ, or join without a car to use the session BRZ. Both drivers follow one checkpoint
lap from neighboring grid slots. The course is shared with the other club events, and only one event
uses it at a time.

To race a friend, add each other as teammates and enter the same marina world. Select **Invite friend**
on the Rookie Cup card and choose their name. They can select **Accept and join heat** on their Rookie
Cup card to start the countdown. The invite holds the second seat for two minutes. Declining, canceling,
or leaving the world clears the reservation.

The first driver across the line earns a restored AE86 title and 200 AVB after both drivers finish.
The title and payout save together to the winning character. A forfeit leaves the title available in
the next heat, and a repeat win retains the original receipt. Load the AE86 from the existing Garage
roster. Rookie Cup and Daily casual claims are independent.

The pilot uses the apron’s published `rookie_grid` positions in the
[course catalog](../avenlab-server/src/assets/staging-career-course.json). The Quayside route, Nico and
Dev’s scenes, and starter grants from restoration and 3v3-first entry are separate campaign work.

### It Works on My Machine

At AVENSKY TECH Yard, a mechanic notices the shop's speed readout jumping over a rough section of road. The player takes a loaned car over the marked route, replays the faulty section at the garage terminal, and selects the matching test. On a second drive, they confirm that the display stays steady. The terminal messages can carry the jokes. **“Works on my machine. My machine hasn't met this pothole.”**

The temporary pilot uses a short shop log and confirmation of the fix. A future workshop replay viewer could make past runs available to a Coder at a qualifying rank. **One More Lap** can introduce a named track enthusiast and prompt a personal project, such as saving for a used race car or restoring one in the garage. Coder and Racing are available as side gigs in the pilot. Main-career assignment and hobby project tracking remain design work.

Use the existing Quayside Circuit as a candidate for a longer club route where its span is open. Connect the campaign rookie race to the [Borrowed Keys plan](STORY_PROGRESSION.md#4-the-campaign-timeline) when its venue and story are ready. Keep the [Quayside route conditions](STAGING_OPEN_WORLD.md) visible so a closed span sends the player to another practice opportunity.

## Contract brief template

Copy this table for each new job or sidequest. A design, world, gameplay, phone, and playtest contributor can pick it up from the same record.

| Field | What to specify |
| --- | --- |
| Career and offer | Field, employer, offer name, stable ID, revision, entry job or promotion requirement, main-career or side-gig eligibility |
| Player experience | The action the player practices, what driving contributes, and what changes with rank |
| World and travel | Published world and revision, start and finish anchors, transport layer, landmarks, alternate approach and exit |
| People and equipment | Contact or crew, supported vehicles or loan terms, equipment, capacity, and shared availability |
| Attempt states | Accepted, active, blocked, recoverable, canceled and complete, with a way back to work after a miss |
| Evidence and pay | Server-observed success, paid unit or fixed fare, partial credit, saved receipt and promotion rule |
| Line bonus | Unlock rank, perk, where it applies, and evidence that the game granted it |
| Phone and world feedback | Offer label and rate, current next action, waypoint, reason for a lock, and completion receipt |
| Sidequest and personal goal | Who offers it, trigger, choice, reward or perk, and a path to pursue the hobby from another career |
| Staging evidence | Full run, one interrupted run, two-client ownership, persistence, phone/controller checks, build and map revision |

Use the existing hauling implementation as a reference for a paid, repeatable field. The job rules and rates live in the [hauling contract catalog](../avenlab-server/src/assets/marina-hauling-contracts.json) and [server settlement](../avenlab-server/src/server/marina_hauling.rs). Borrowed Keys and other authored story beats follow the [quest pipeline](QUEST_PIPELINE.md).
