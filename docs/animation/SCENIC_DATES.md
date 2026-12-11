# Scenic dates and romance

**Design proposal for Avensky** · The open road is the main activity. A passenger
can make a familiar drive feel different. A solo player can take the same road,
see the same sunset, play the same music and discover the same places.

The current Game Master review has 50 draft scenes, including 18 romantic
conversations and gestures. Eleven of those 18 have a motion invitation.
It uses two drawn adults. The invitation controls simulate both roles locally.
Everything below about live dates, player memory, destinations, additional
clips or performance systems is a proposal. Release stays under owner review.

## Contacts journal · Development branch

Social → Contacts → Stories & titles opens the character's private journal.
The twelve short text stories are independent of the 50 Game Master studies.
They use the existing Harbor NPC dating state. They do not assert a physical
trip, change a relationship preference or authorize a player gesture.

Start a story with a current partner. Choose a playful or sincere line and
answer the invitation. Revisit for the other ending. Completing one story
with multiple contacts still counts once. The first accepted ending records
the partner and delivery. A finished story remains on that career after a
breakup. Leaving, expiring and declining multiplayer interactions earn nothing.
The only public field is the title the player deliberately chooses to show.

| Milestone | Available titles |
| --- | --- |
| 1, 5, 10 and 12 distinct accepted stories | First Spark, Hopeless Romantic, Player / Chad / Baddie, Love Legend |
| Decline 5 distinct scripted NPC dates | Heartbreaker |
| 3 neighborhood dates | Girl Next Door / Boy Next Door / Local Sweetheart |
| Each set of 3 coastal, music or rivalry dates | Sunset Chaser, Mixtape Muse, Perfect Match |
| All four themes | City Lights |
| 5 dates with one partner | Going Steady |
| 3 or 6 playful first endings | Comic Relief, Smooth Talker |
| 3 or 6 sincere first endings | Open Heart, Old Soul |

Aliases are player choices for the same milestone. The body rig never imposes
a label. No paid unlock, stat bonus or repeated invitation grinding is required.
Current awards track text story choices. The physical outings below are future work.

## The first drive worth building

**The long way home** begins with two friends at the garage. Either player
can suggest an overlook stop. The other can join as a passenger or follow in
their own car. The radio is playing something they heard on a previous drive.

| Moment | What the players do | How the game responds |
| --- | --- | --- |
| Leave | Choose the coast or the winding climb | Put one optional stop on the existing navigation display. Keep driving controls live. |
| Cruise | Passenger tags a view or picks a song | One short exchange at most. Leave a full verse of quiet. A solo driver gets the view without a prompt. |
| Detour | Miss the turn or get caught in rain | Offer the next turnout or a diner. No failed objective or relationship penalty. |
| Park | Stop in the overlook parking area and get out | Offer a photo, lean on the railing, share a joke, or simply stand together. |
| Connect | One selects **Cheek kiss** on the named partner. The partner taps **Accept** | A glance, a step, a brief kiss and a return to personal space. The moment can be completely silent. |
| Leave | Change the radio, part ways or keep driving | The next drive may recall a favorite song or a shared joke if both enabled memories. No automatic next gesture. |

**The joke that comes back.** First trip, one driver says “That’s the third
time we’ve passed that little red boat.” The passenger says “Fourth. You were
looking at me the first time.” On a later trip, the passenger spots it first.
“Eyes on the road. I’ll count the boats.” Only play that callback if the pair
actually heard the first exchange.

## What Accept means

1. The initiator picks a specific interaction and a named partner. Show the
   action, partner and role on the receiving device. A cheek kiss and a kiss
   on the lips have different invitations.
2. The recipient taps **Accept** once. The animation starts on a shared server
   time. No spoken confirmation, voice recognition or dialogue selection is
   required. Optional lines occur in a natural pause, never during a kiss.
3. Either player can stop. Decline, withdrawal, timeout, loss of eligibility,
   disconnect or movement closes the request and restores controls. Stay
   quiet on decline. Give the recipient a mute option and suppress repeat
   invitations. Never penalize a player for declining.
4. One acceptance covers only the named action. A ride, prior date, friendly
   gesture, relationship label or high affection grants nothing further.
   A new gesture needs a fresh selection. A sustained dance can continue until
   either party stops. No automatic change of partner or escalation.
5. Restrict the romance list to eligible adult characters and players with
   romance enabled. Missing eligibility hides it. Respect blocks, friend
   filters and player preferences. Keep friendship, rivalry and work usable
   separately. An NPC can decline or initiate based on their own preferences.
6. Shared-world bystanders can see ordinary animations. Invitation details,
   subtitles, history and decisions stay with the pair. Sensitive drafts stay
   in Game Master review. No blackouts in the current studies.

### Multiplayer implementation

Use the reciprocal checks in [hub greetings](../../avenlab-server/src/hub/greetings.rs)
as a reference. Keep the public handshake, high five and fist bump allowlist
unchanged. Add a distinct server request with a short-lived offer ID, both
active character IDs, the exact action and variant, starting roles, room and
expiry. Accept must come from the invited connection for that offer. Consume
the offer once. Reject stale, replayed, swapped and crossed requests. Resolve
competing invitations without changing the player's selected target.

For the first release use grounded walkers, unobstructed approach, usable
footing and action-specific spacing. The existing greeting distance is a
starting check for greetings only. Revalidate before contact and through the
hold. Replicate shared progress and actor transforms. Keep world movement
server-owned. If alignment fails, return to idle with no teleport or forced
touch. Stop locally on withdrawal, then reconcile both clients.

Start at Harbor's existing `overlook-turnout` parking zone. Confirm the stop
on the server, disembark, then start a walking interaction. Passenger booking
and seat assignment remain separate. Keep moving vehicles free of driver
interaction menus and contact poses. Defer seated interactions until belt,
door, headrest, steering and exit clearance are tested.

## Romance catalog

These are animation directions and proposed variants. A row can share a
base motion with different timing and acting. Count each shipped clip only
after rig and in-world validation.

| Family | First takes | Later variants and acting notes |
| --- | --- | --- |
| Attraction | Catch a glance, smile away, mirror a lean | Nervous sleeve fidget, brave second look, secret crush remembered privately. Never infer another player's feelings. |
| Walking | Offer a hand, stroll hand in hand | Interlaced fingers, linked elbows, slow promenade, release at curbs or unequal speed. |
| Affection | Shoulder lean, side hug, warm embrace | Reunion hug, forehead rest, cheek brush, jacket offered on a cold evening. |
| Kisses | Left or right cheek, forehead, quick lip kiss | Temple, back of hand, nose, air kiss, lingering goodnight, shy first kiss, laughing interrupted kiss. Select each contact type explicitly. |
| Dancing | Side-by-side two-step, relaxed close sway | Ballroom turn, salsa basic, goofy mirror dance, missed beat and recovery. Keep the partner and contact style fixed. |
| Everyday dates | Share a playlist, split fries, set a photo timer | Ferry ride, café napkin drawing, sunset picnic, stargazing, shelter from rain. |
| Tension | Misread a photo, miss dinner, cool off | Discuss jealousy without demanding access to messages. Apologize, try again another day, stay friends or leave. |
| Rivalry | Compare lap times, tease a rival, offer a spare | Respectful rematch, rivals as teammates, mutual interest only if both opt in. |
| Long-term roleplay | Remember a song or a favorite view | Anniversary drive, introduce friends, revisit a first date, part amicably. Relationship milestones require mutual choice. |

**Kiss direction.** Give each take anticipation, approach, contact, release
and a readable ending. For a cheek kiss the receiver turns slightly and the
giver approaches the offered side. For a forehead kiss lower the chin and
solve the height difference through stance. For an interrupted kiss let both
break into laughter before contact. For a goodnight kiss hold the eye line
after release. Keep hands visible, feet planted and faces clear of sunglasses,
hair, hats and collars. Use a non-contact fallback when reach fails.

### Comedy with timing

| Setup | Payoff | Reuse |
| --- | --- | --- |
| Two steps at a beach party | “I’ve seen three. That little hop by the railing.” “That was a bee. I might keep it.” | Bring the hop back on the next chorus. |
| One last churro for the photo | A gull flies past. Both protect the churro and the timer catches the panic. | Recreate the photo on the next trip. |
| Confident lean on the parked car | A coat slips on polished paint. Recover with an absurdly formal bow. | Works solo or with a partner trying not to laugh. |
| Both reach for the last fry | Freeze, slide it back and forth, then split it. | A friendly truce after a race. |
| Matching umbrellas open together | A harmless bump, startled blink and exaggerated apology. | Rainy dates and cordial encounters. |
| A very serious serenade | The parked car's wipers squeak on the beat. Turn it into percussion. | Bridge to the future music pack without requiring it. |

Slapstick uses staged props and recoveries. Keep it harmless, reversible and
optional for both actors. No damage, forced falls, loss of items or interference
with another player's car. Give setup, anticipation, surprise and reaction
separate timing markers. The funniest beat may be the silent look afterward.

## Routes and reasons to return

These are destination concepts for the single San Diego and Baja world.
Only use roads and stopping areas that have passed traversal and parking checks.

| Route concept | Daytime | Evening or weather variation |
| --- | --- | --- |
| La Jolla coast to Torrey Pines | Beach walk and photo challenge | Sunset lookout and a shared song |
| Mount Soledad | Winding climb and a picnic | City lights, quiet conversation and a longer route home |
| Downtown to Coronado | Marina walk and ferry jokes | Bridge reflections and dancing on the promenade |
| Imperial Beach to Playas de Tijuana | Churro stop and boardwalk | Rain shelter, a warm drink and a bilingual inside joke |
| Tijuana to the Baja coast | Roadside café and a scenic stop | Acoustic patio set once the performance pack exists |

Keep the first outing short and interruptible. No dedicated dating map, daily
romance chores, mandatory cutscenes or affection currency. Existing navigation,
parking, social controls, radio and photo opportunities should carry the date.

### Personality and memory

Use the existing character personality to vary delivery. A shy character
holds eye contact a beat late, a playful character exaggerates a bow, a
direct character cuts the joke short. Allow quiet play. Keep attraction,
trust, familiarity and rivalry independent. Affection buys no privileges.
An argument can end in a pause, apology, changed plans or friendship.

Store optional memories by stable career pair. Keep a short list of confirmed
shared events such as song, stop, photo or joke ID. Require both participants
to opt in to shared callbacks. Keep private crushes private, allow forgetting,
and suppress recall after blocks or changed identities. Avoid free-text chat
history. Save once per completed event. Never advance from a preview, failed
request or abandoned route. Offer localized text first, then reviewed English,
Latin American Spanish and Japanese voice variants where they fit.

## Delivery order and release checks

| Pass | Scope | Ready when |
| --- | --- | --- |
| 0 · Review | Current 18 romantic scenes and 11 invitation studies | Owner can compare quiet and banter takes, export decisions and decline silently. No gameplay unlock. |
| 1 · One scenic stop | Overlook, shared song, photo, inside joke, two-step, hand offer, cheek kiss | Two real clients can finish, skip or leave in either role, including a purely friendly trip. Prove controller, touch and keyboard input. |
| 2 · Contact | Walking handhold, hug, cheek and forehead variants, goodnight kiss | Validate short and tall pairings, swapped roles, both approach sides, uneven ground, clothing and latency. |
| 3 · Character | Jealousy, repair, rivals, crushes and callbacks | Verify memory isolation, mutual opt-in, no repeat spam, no decline penalty and graceful reconnects. |
| 4 · Places | New verified stops, rain, beach party and comedy props | World streaming, parked vehicles, NPC traffic, witnesses and camera clearance pass on real devices. |

For each pass test cancellation before approach, during approach, at contact
and during release. Test an expired offer, two simultaneous offers, a forged
sender, a blocked pair, tab switch, car departure and disconnect. Record both
viewpoints in slow motion. Check wrists, fingers, planted feet, eye lines,
body clearance, cloth, hair and prop collisions. Review marks never promote
a draft automatically. Reuse owned assets and open tools. Flag costs before
buying instruments, mocap, animation packs or recording services.

## Separate future expansion · Rockstar

Keep this in planning until the scenic route works on its own. The smallest
show is one song, one front person, one microphone and a small café audience.

| Role | First performance | Next level |
| --- | --- | --- |
| Front person | Walk on, adjust stand, count in, sing a verse, work the chorus, bow | Handheld mic, call and response, stage walk, band introduction, encore |
| Guitarist | Strap fit, ready stance, downstroke, chord changes, damp strings | Acoustic seated set, electric lead, solo and duet cues, alternate handedness |
| Pianist | Bench alignment, hand placement, chord loop, pedal, release | Independent melody and bass, glances at the singer, standing ovation |
| Audience | Listen, sway, applaud and take a photo | Group singalong, encore request, supportive friend or friendly rival |

Drive timing from the song timeline with tempo changes, bar markers, phrase
cues and late-join synchronization. Check mic grip and stand clearance, both
guitar hands, piano key reach, pedal contact and transitions out of the song.
Start with original or cleared music. Grow from a café to a waterfront stage,
then a festival as the singer career grows. A couple can attend together, and
a solo player can play the same gig. No music expansion dependency for dates.
