# Wardrobe import and animated fit log

Start with one representative outfit and the pieces most likely to interfere. For a long vest, test the underlying shirt, trousers and belt before fitting the rest of the pack. Keep each original privately archived. Add one entry per tested combination using the record below. Carry forward methods and failure cases. Recalibrate distances, pose parameters and body masks for each new rig.

## What Rook taught us

| Observation | What to do on the next import |
| --- | --- |
| The conservative vests preserved the original count of companion vertices within 5 mm, yet fingers crossed the hem during BRZ entry and exit. | Use bind-pose distances to compare static revisions. Test posed triangle surfaces, including the actual hands and all split meshes of the companion. |
| A local correction reversed small triangles. Independent adjustments can split a UV seam. | Group coincident seam positions while smoothing. Keep the exported vertices separate. Reimport the output and check for reversed or newly degenerate faces, seam separation and changed binary ranges. |
| On the earlier pose, checking every 0.2 seconds found 3 affected transition samples for Vest 04 and 20 for Vest 05. The 60 Hz trace found 26 and 225 respectively. | Include endpoints and measure every simulation tick through short movements. Check intermediate times around the worst frames. Reject missing frames or missing layers before interpreting zeros. |
| The penetrating vertices followed thumbs and fingertips. Narrowing the vest would have changed its silhouette. | Inspect skin weights and the nearest joint first. Compare the original and trial on the same actor. If both fail during one gesture, test the arm path before editing the garment. |
| The Shirt 04 tie and sleeve hit at different times. The long tie followed the forearm. Changing the grip angle alone moved the problem between shirts. | Track hardware, ties and sleeve panels separately. Group by garment for the frame count. Test both the reach and the release in the moving object's coordinates. Measure wrist travel and joint rotation as well as clearance. |
| The knuckle met the handle, yet fingers intersected the panel. Hair cards touched the Chevron rim even after the collar was lowered. | Inspect fingers from the side and along the door edge. Review hair with alpha and lighting enabled. Separate intended contact, hidden geometry, visible breakthrough and unreviewed hits. |
| The optional harness intersected all three presets. Vest 05 met the spare belt in every steering sample. | Test the shipped preset first. Record optional combinations separately. Verify removing or changing a piece restores body coverage and preserves dyes and saved choices. |

## Intake and comparison

1. **Inventory.** Record ownership, item and slot IDs, actor revision, source and trial SHA-256, byte sizes, texture references and the code revision privately. Keep commercial files, screenshots, signed URLs and object locations out of Git. Use a fresh output directory.
2. **Bind.** Check units, axes, root transforms, bone parents, inverse binds, weights, UV seams and material assignments. List the meshes that actually loaded. Check visible skin independently of covered partitions. Test equip, discard and removal on two actors to catch shared-state changes.
3. **Compare.** Replay the approved original, unmodified trial and any pose-dependent preview separately. Keep the rig, pose time, layers and camera fixed. For a position-only edit verify all other buffer bytes, bounds, normals under light, texture identity and topology after reimport.
4. **Exercise.** Inspect walk and run cycles, crouch descent and rise, sitting, both steering extremes and intermediate angles, and complete vehicle entry and exit. Check shoulders and neckline from behind, straps and belts from the side, and the seat, rear hem, buttocks and thigh slits in profile. Record any proxy pose explicitly.
5. **Review.** Log affected frames, denominator, consecutive tick ranges, peak frame, cause, attempted fix, new regressions and unresolved combinations. A pair count includes repeated touches and says nothing about depth. Watch continuous playback at normal speed and inspect the worst frames under neutral and garage lighting. Record device, resolution, frame time and reviewer disposition separately.

## Rook pilot · #512 and draft #543

The [static trials](../../scripts/characters/rook/README-medieval-smooth-clearance.md) fed the [private animated replay](../../frontend/scripts/rook-fit/README.md). The runner currently supports the two numbered Rook vests and Chevron. Add the incoming asset's own pinned inputs, binding and comparison surfaces before using that runner for another pack.

| Check on the private trials | Reference | After | Scope |
| --- | ---: | ---: | --- |
| Vest 04 against visible skin | 26 / 692 | 0 / 692 | Entry and exit, 60 Hz, reference 12a0752 |
| Vest 05 against visible skin | 225 / 692 | 0 / 692 | Same transitions and reference |
| Shirt 04 against opening door | 20 / 52 | 0 / 52 | Reference 757b65e, ticks 65–78 and 86–91 |
| Shirt 05 against opening door | 3 / 52 | 0 / 52 | Reference 757b65e, ticks 87–89 |
| Exposed skin against paint, Chevron | 32 / 52 | 0 / 52 | Reference 1a1fa57, opening ticks 59–110 |
| Exposed skin against paint, each vest | 31 / 52 | 0 / 52 | Same opening window and reference |
| Exposed skin against handle, each outfit | 28 / 52 | 0 / 52 | Same window. Check proximity separately. |

The idle pose moved the wrists about 49 mm outward for these flared vests. The opening gesture then rolled the forearm while preserving hand orientation and led the cuff past the door edge. Both shirts also cleared 51 intervening half-ticks from tick 59 to 110. Peak forearm rotation between 60 Hz frames fell from 1.342 to 0.413 radians. Maximum wrist travel increased from 67 to 72 mm per frame, within the existing 75 mm guard. These are measurements for this combination only.

### BRZ handle review

The middle knuckle tracked the handle to within 0.1 mm at 1a1fa57, while the fingers went through the painted panel. For the native Rook driver, move the knuckle target 69 mm out and 5 mm along the door in the rotating panel frame. Bow the approach away from the handle and lead the release past the edge. Keep the authored finger curls. The nearest skin triangle was weighted most strongly to the left middle fingertip on all 18 full-grip ticks per outfit. The handle gap was 0.42 mm and paint clearance was at least 18.64 mm. Peak 60 Hz wrist and elbow steps were 68.4 and 46 mm. Peak forearm rotation was 0.329 radians or less.

For new props, locate the modeled contact surface, check that there is room behind it, and measure the moving surface against the skinned hand. Record the nearest bone and the range of unsigned gaps along with intersections against both the intended contact and surrounding surfaces. A gap alone cannot distinguish a touch from a crossing. A clear panel can also hide a hand floating away from the handle. View the approach, first contact, pull, release and follow-through from the side, along the edge and overhead. This pull looks like a fingertip touch. A convincing wrap still needs review.

### Shirt 05 wrist coverage

Looking along the door edge exposed a gap between the hand and the short cuff. Restoring a broad strip of hidden skin alone exposed skin through the sleeve. The revised Shirt 05 retains a narrower strip and moves cloth, ties and studs together on an actor-owned copy. No new reversed or degenerate faces appeared in the bind-space check of 14,948 triangles. The source buffers, texture maps and rig stay intact.

On the revised reach with the original cuff, Shirt 05 met the permanently exposed skin at 126 of 343 entry ticks and 104 of 349 exit ticks. The revised cuff against **all** visible body sections had 42 of 343 entry ticks and 0 of 349 exit ticks with contact. Inspect entry ticks 86–95, 232–244 and 250–268. Tick 87 had the most pairs (251). Counts include touches. The conservative Vest 05 itself clears the visible wrist in steering. The separate offline drape preview touches it at steering inputs −0.75 and −0.625. Keep that preview out of the game.

For future imports, review the skin cut from inside the sleeve. Include every visible part of any normally hidden body region in the measurement. Test shirt against skin and vest against shirt independently. The two tests can disagree even when the hand clears the car.

**Hold.** Vest 05 still touches fingers in four of eight simulated crouch poses. No native squat clip was available. Resolve the wrist and cuff fit, stiff tie motion, shoulder and rear-panel breaks, harness and belt conflicts and Chevron hair contact. Full-resolution garage review, continuous motion and physical-device checks remain open. No geometry or texture changes were needed for the hand and sleeve corrections.

## Copy into each private import record

| Field | Record |
| --- | --- |
| Identity | Pack, piece, slot, actor, rig, code revision, license, original and trial digests and sizes |
| Assembly | Bound meshes, covered partitions, companion layers, hair, optional probes, vehicle and side |
| Integrity | Reimport, topology, seam, bind, weight, texture and material results |
| Reproduction | Command, clip or probe, phase or ticks, rate, transforms, camera, lighting and private evidence |
| Before and after | Surface pair, affected frames / measured frames, intervals, worst frame, joint motion and visible severity |
| Decision | Cause, tried and rejected changes, retained fix, regressions, untested cases, device results, owner and next check |
| Status | Candidate, fitted, visually reviewed, device tested and release approval recorded separately |
