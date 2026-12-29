# Cloud road reviews

Open [staging reviews](https://staging.avensky.com/reviews.html) in a signed-in browser. The page runs separately from the garage. It checks for a new client every 30 seconds while visible and on return to the tab. Save notes before loading an update. Opening a review does not claim the game socket.

## What each view proves

- **Road builder** renders sample sections with the shared lane profiles, sector compiler and road decoder. Palm shows the two-lane ramp and an illustrative crossing. I-5 has four through lanes each way, Silver Strand has two each way and the Coronado deck has three plus two. The grades, alignment and surroundings are synthetic. The default position saves locally so the same camera can be compared between client builds. Scrub to other positions and save notes there. Approval records a local decision about that image only.
- **Free Drive** opens the normal staging garage with frame capture enabled. Enter the world, drive and choose Save frame. Both driving cameras sample the game canvas before the interface. Return to reviews to inspect the image, vehicle position, speed, available tire contact and map revision. A verified surface can also supply native manifest and collision IDs. Check these IDs when comparing builds because a client commit alone cannot identify an installed room.
- **BRZ runs** stores each latest checkpoint from the existing guided drive. Use a matching private guide. The Point Loma and earlier IB/Palm guides require different installations. Closing the lap tab ends the test. A saved checkpoint is evidence of partial progress only. Review the full report for wheel contact, braking, underpasses and any errors.
- **Saved views** keeps local builder images and decisions. Use Save JPG and Details JSON to keep a copy. Browser history uses IndexedDB scoped to the signed-in email. Separate browser profiles protect shared devices. Clearing site storage, changing email or switching browsers can make previous results unavailable. No screenshots or notes from the game are uploaded.

## Cloud runs

[Road reviews](https://github.com/Avensky/Avensky/actions/workflows/road-reviews.yml) runs on relevant pull requests and main changes, and supports manual dispatch. It runs on hosted Linux with read-only source access. Download the artifact for the desired commit within 21 days, extract it and open index.html. Compare matching files between commits. It includes generated views, short camera sweeps and desktop and phone viewport checks. This job has no private inputs or staging session. Keep it independent of staging publication.

For an installed-world review record the client SHA, map revision, room manifest when available, observed location and camera. Compare the actual render and drive against the intended lanes, terrain supports and underpass space. Record observed failures separately from compiler and browser smoke tests. Integration, physical device testing and release approval require their own evidence.
