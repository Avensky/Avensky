# Avensky Story and Quest Plan

## Borrowed Keys

Proposed base-game campaign and expansion framework, December 1, 2026

At AVENSKY TECH Yard, Uri gives a struggling gearhead a delivery job and lends them a shop car. A friend later offers a lucky opening in a rookie race. Winning opens a modest future: honest work, a vehicle of their own, people who remember them, and eventually a home. When a criminal business network threatens those people, the player uses the same driving skill, mechanical judgment, and local relationships that built that life to protect it.

Two signature driving stories deepen that life: an AE86 tofu-delivery route down a mountain and an FR-S circuit around an original lake, with rock tunnels opening onto the water. They connect the player's daily livelihood to the racing culture that makes owning a car feel special.

Street Racing Syndicate is the main influence on the nighttime car scene: personal builds, recurring competitors, money earned and reinvested, and a reputation people recognize. A GT-R-versus-Charger street drag becomes one of the signature local showdowns. Additional film, television, and game references give the broader driving calendar distinct personalities.

The emotional promise is simple: first, someone gives you a chance; eventually, you become the person who can give someone else one. The player can be charming, shy, sarcastic, proud, or difficult. Loyalty is the through-line. Their name, appearance, gender, voice, and established personality remain their own.

Borrowed Keys is the proposed complete vanilla campaign. Its home region includes the harbor city, the ridge roads, and Lake Aster; its progression includes the first car, legitimate income, relationships, and an attainable owned home. The central story reaches its ending within this base game. Later expansion packs introduce further cities and self-contained questlines while continuing the same character's life.

This is a proposed story and progression design. Quest titles, new characters, prices, timing targets, and expansion concepts are provisional. The first alpha milestone is a small part of the intended base game. Section 10 sets the base-game boundary and expansion framework; section 11 records repository foundations and implementation gaps.

## Plan ownership and shared-world direction

This file owns the proposed story, cast, quest sequence, progression fantasy, and expansion treatments. The latest design direction is a shared public world: ordinary quests, work, dailies, NPC conversations, and romance take place around other players. A personal quest journal or relationship history does not make its location a private copy. Some objectives are deliberately contested; another player can complete or claim one first and make the next attempt wait for its published respawn or next availability.

Use the companion plans as the technical policy authorities:

- [World design](WORLD_DESIGN.md) defines shared presence, coherent NPC and world state, event effects, and the narrow reasons to admit a separate instance.
- [Quest pipeline](QUEST_PIPELINE.md) defines objective availability, claims and respawns, participant credit, scene boundaries, persistence, and reward authority.
- [Character creation plan](CHARACTER_CREATION_PLAN.md) defines how the existing character, identity, personality, appearance, and saved choices enter this progression.
- [World roadmap](WORLD_ROADMAP.md) sets implementation order, dependencies, and acceptance gates.

The narrative below supplies examples for those policies. A closed race course means controlled access during an event; it does not by itself mean a private instance. Earlier story versions and incompatible pivotal scenes can justify a separate space for the affected part of a quest. The existing private menu garage and any explicitly private home interior keep their defined roles. This planning document does not claim that the proposed shared quest, relationship, or instancing systems are already implemented.

## 1. The kind of hero Avensky needs

The player wants ordinary things with personal meaning: a reliable car, enough money to say yes to a night out, a workshop where they belong, and somebody waiting when they get home. Let the player experience that life before threatening it. Two hopeful acts give the later conflict something specific to endanger.

The newcomer rode into the city alone with one bag and a shop address. Back home, the sisters shared a bathroom mirror and Mom measured ingredients with a blue bowl. The player can drive, but wants to learn what happens on the other side of a service counter. Uri's shop is the first door worth knocking on. Their first garage line catches them rehearsing that small act of nerve. Later, a song on harbor radio or a new outfit brings home back to mind. The garage remembers those details while the player builds a life here.

Their antihero quality comes from stubborn loyalty, questionable methods under pressure, and the temptation to put one loved person above everyone else. Their development is learning to protect that person without treating the rest of the city as disposable. The story can challenge their choices while taking their devotion seriously.

Driving remains their strongest skill. Major missions revolve around reaching people, moving them, carrying something important, reading roads, managing a vehicle, or relying on a mechanic's judgment. On-foot encounters connect those moments. The final act should still feel like the climax of a gearhead's story.

Quiet preparation is the preferred approach because it protects witnesses, keeps evidence intact, and reduces disruption. A direct confrontation remains an authored route with its own dialogue, recoverable mistakes, and consequences. Ordinary work and organized competition fund the player's life; defeating enemies is not the main money loop.

### Unarmed beginnings and later vehicle equipment

**The protagonist starts with an ordinary unarmed road car.** Uri's delivery
loan, Nico's race loan and the first owned starter establish work and driving.
They do not grant a roof gun, an armed test loadout or combat abilities. The
current official Harbor enforces this through a server-owned room capability;
the client also removes its weapon models and controls. Competitive 3v3 kits
remain separate from this story progression.

**Proposed later mission: A Different Kind of Build.** During Act III's
preparation, after the compromised police response, a workshop contact offers
to prepare a compatible vehicle for an authored rescue or defense encounter.
This is an optional branch beside **Our Kind of Map**, not a renumbering of
Q01–Q25 or a requirement for the quiet approach. The scene should emphasize the
character's reluctance and the practical cost of changing a familiar car.
Completing the workshop mission can award an installation entitlement; it does
not silently equip every vehicle in the garage.

The eventual implementation needs four separate checks:

| Gate | Future authoritative record |
| --- | --- |
| Earned access | This career completed the required workshop mission; its unique reward receipt prevents replay grants. |
| Compatible vehicle | The selected chassis has an authored compatible mount, attachment geometry and supported module list. Unknown compatibility is unavailable until reviewed. |
| Actual installation | The module is installed on the specific owned vehicle or a recorded mission loan, with its cost/inventory change committed once. A preview is not an installation. |
| Allowed encounter | The room or declared mission encounter permits its use. Personal progression cannot turn on combat for an otherwise unarmed shared starter area. |

The compatible vehicle list remains undecided. Some cars may support a small
installation, others may use a different module, and some may remain ordinary
road cars. Keep that decision in authored data. If an optional direct route
requires equipment the player's favorite car cannot accept, supply a recorded
compatible mission loan or preserve another viable approach. The player's
sentimental starter and quiet route remain useful. The workshop mission,
per-vehicle installations and their entitlement schema are future work; the
present room capability is only the unarmed-start foundation.

## 2. Recurring people

**Uri, the creator and first employer — AVENSKY TECH.** A male creator persona who builds technology, knows the neighboring shops and needs a reliable delivery driver. He offers work before asking for loyalty: a quick introduction, a tossed set of keys and a practical first run. His three-bay Tech Yard is a shared starter business, with room for mechanic and body-shop friends to join later. The initial world avatar is provisional; later models can improve his likeness without changing the NPC's identity or saved progress. [The Tech Yard implementation](TECH_YARD.md) records the current loan and delivery boundary.

**Nico Serrin, the friend — proposed new character.** A talented mechanic whose generosity outruns the workshop's margins. Nico gives the player a borrowed car and a race opportunity after seeing their ability. Nico is neither a secret crime boss nor a creditor waiting to betray them. They need help, make mistakes, and have their own unfinished restoration project. The eventual repayment should be something the player wants to do.

**Sol, the close relationship — proposed story expansion of an existing contact.** Sol already belongs to the harbor's social circle. In this treatment, Sol helps document community events and has an independent ambition to record the neighborhood before redevelopment erases it. Their support includes practical help, humor, disagreement, and shared plans. Sol is the example used below; the production system can bind this role to a supported, established NPC relationship through an explicit player choice. A close friendship can carry the same story when the player declines romance.

**Inez, the parts-shop owner — existing contact.** Inez introduces work, remembers who keeps promises, and connects the player with people whose businesses rely on the harbor. Her shop becomes a reliable place for ordinary conversation and later for rebuilding confidence. Inez, Dev, Ren, and Sol are established by the [current contact definitions](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/frontend/src/game/social/conversationModel.ts); their campaign roles below are proposed expansions.

**Dev, the auction host — existing contact.** Dev organizes the first prize handover and later helps explain a vehicle's documented history. Auctions become places to hear stories, find a practical second vehicle, and recognize patterns in the antagonist's pressure on small businesses.

**Ren, the rival driver — existing contact.** Ren initially calls the first win luck. A rematch can earn respect through clean driving, improvement, or an honest admission after losing. Ren can become a collaborator without losing their competitiveness. Friendship and rivalry can coexist.

**Celia Ward and Breakwater Group — proposed antagonists.** Breakwater wants control of harbor logistics and valuable property. Its criminal wing uses intimidation, manufactured disputes, and a compromised harbor police command to force independent businesses into cheap sales. Ward has a bounded objective and depends on contracts, intermediaries, and public credibility. This gives the player specific things to expose rather than an infinitely powerful enemy.

**An outside reporter and an honest investigator — proposed supporting roles.** Introduce both through ordinary community scenes before the crisis. The compromised local command makes asking for help difficult, but credible allies outside that chain give preserved evidence a destination. Neither arrives at the ending to solve everything for the player.

### Personal relationships with a shared visible cast

Record affection, trust, history, and authored milestones per character, while keeping the public NPC's location and physical action coherent for everyone present. Other players can see a conversation, outing, or romantic interaction and continue their own lives nearby. A personal dialogue panel can show the appropriate words without hiding the surrounding players.

If Sol is already participating in a visible outing, another interaction uses the NPC availability rules in [World design](WORLD_DESIGN.md) and [Quest pipeline](QUEST_PIPELINE.md). The other player may wait or choose another activity. Do not silently place a different Sol in each player's car, or play conflicting physical scenes in the same room. A personal relationship record does not confer permanent control of the public actor; exclusive relationship promises and shared availability must follow the declared social policy. Ordinary romance remains public unless the players deliberately enter an established private space or the particular story scene has an explicit instancing reason.

## 3. Two ways into the same life

### The story entrance

The opening starts in the existing garage and continues into the shared AVENSKY TECH Yard. Uri introduces the neighborhood through legitimate work: borrow a shop demonstrator, meet Inez, collect parts and finish the run. The practical exchange stays visible to nearby players; a short key-toss scene does not require a private instance. This opening job gives Nico a reason to notice the new driver.

Nico then has a race-ready car and a spare entry in a sanctioned novice harbor event after another entrant withdraws. Dev's local club has a modest restored road car as the winner's prize. Nico lends the race car; the prize is a different car that can legally become the player's. Uri's delivery loan and Nico's race loan are recorded separately from that eventual title. The original Q01–Q25 identities remain stable; the new work introduction is a prologue rather than a renumbering of saved quests.

The luck is getting the opportunity. Winning remains the player's achievement. Avoid a scripted crash that guarantees victory or a sudden challenge against an implausibly weak champion. A clear route, a novice field, allowed control assists, and retries let the player learn. The Rookie Cup can be a scheduled public event with other entrants, spectators, and one shared result for each heat. Event eligibility and assist rules are advertised consistently; one entrant cannot privately change the opposition or difficulty for everyone else. A lost heat can lead to practice, the next eligible heat, or the restoration route.

If the player loses, Nico does not abandon them. They can retry with the loaner or complete a short restoration route to earn an equivalent basic starter. Progress never requires paying for a vehicle they need in order to earn money.

### The 3v3 entrance

“Play 3v3” grants a basic owned road car immediately and leads into the existing competitive flow. A brief first arrival at the harbor venue can satisfy the intended visit-before-remote-queue rule without requiring the campaign. This first-visit flow and continued hub queuing are proposed integration work.

The road car is for the player's world life. Existing Tank, DPS, and Support kits still govern 3v3, as described in the [alpha mode documentation](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/avenlab-server/src/alpha/README.md). Story purchases do not improve those competitive combat statistics.

| Entry route | First owned vehicle | Story reward and return path |
| --- | --- | --- |
| Win the opening race | The restored Rookie Cup starter | Personal handover, commemorative appearance, and one first-win bonus |
| Lose and continue | Equivalent starter after a short restoration quest | Retry the cup later for its commemorative rewards |
| Start with 3v3 | Basic road starter immediately | Play the origin later without resetting current cars, money, or relationships |

Record one free starter grant per character. A quick-start or restoration player who later wins the cup receives its optional appearance, title, and the same one-time first-win bonus available to a story-first winner. They do not receive a duplicate saleable starter or an AvenBits replacement. The cup win bonus has a separate claim identifier from ordinary race-completion rewards. Replaying an already rewarded origin is practice; the first eligible cup win remains claimable. Repeatable race events use their own validated result identifiers. The two starters share the same functional class; the story prize's early advantage is its history and appearance.

“Play your origin” can frame an out-of-order prologue as a remembered event. Its conversations must not overwrite relationships formed afterward. Do not replace an upgraded vehicle automatically or reset owned items to make a flashback look convincing.

## 4. The campaign timeline

The chapter sequence controls story time. Calendar descriptions below express narrative pacing, not mandatory real-world waits. Players can spend longer with racing, work, or friends between open chapters. Shared objectives can still have visible schedules, occupation, or respawn waits. Once the rescue episode starts, required resources do not depend on unrelated earning or daily grinds. Admission and checkpoint rules preserve its urgency without running a hostage countdown while the player is offline.

Use the shared world for each step unless its particular physical state or story time cannot coexist with the public world. A historical replay is an explicit visit to an earlier story version, not a silent change to the city other players occupy. Section 5 gives concrete examples; [Quest pipeline](QUEST_PIPELINE.md) owns the actual boundary and return rules.

### Act I — Someone hands you the keys

Story period: the arrival weekend. Main places: the existing garage, Quayside Circuit, Inez's shop, and the waterfront. Emotional movement: uncertainty becomes possibility.

**Prologue. A Place to Start.** Arrive at the shared three-bay AVENSKY TECH Yard, meet Uri and accept a shop car for the first delivery run. A relaxed keys toss makes the trust tangible. The player keeps their created name, appearance and personality. Inez's existing delivery supplies the first working loop and AvenBits receipt in alpha; a later campaign integration must recognize that completed job instead of paying or resetting it again. Uri's loan ends as a work obligation when that receipt is committed. The next story opportunity is Nico's race invitation, not a sudden leap into crime.

**01. A Seat at the Starting Line.** Nico finds the player working on something they cannot yet afford to finish. A late race withdrawal creates an opening. The player helps prepare the loaned car, chooses a personality-driven response, and takes a short guided drive through the real garage shutter into Harbor Gate. Nico points out the amber gantry and familiar workshop contacts. The reward is trust and access to a chance, not money.

**02. One Lucky Shot.** The novice event uses Quayside Circuit. Ren notices the unfamiliar entrant. The race teaches readable checkpoints and clean overtaking. A public novice heat uses consistent rules for its entrants; a retry joins the next eligible heat, and separate practice can offer adjustable coaching. Winning earns the modest restored prize car. Losing keeps the retry and restoration routes available. The results board records what actually happened. The player earns the finish rather than watching a cutscene declare them talented.

**03. Your Name on the Title.** On a win, Dev hands over the prize car and its history. On the restoration route, Nico hands over the completed basic starter and acknowledges the player's work and recorded race result. The car has worn trim and an imperfect finish, but the keys belong to the player. Choose a small decal, interior keepsake, or paint accent, then take Nico for a drive and return the loaner. This establishes the sentimental vehicle the player can keep throughout the campaign.

**04. Enough for the Weekend.** Inez offers the first paid parts delivery. The player visits a working business and helps with a small roadside problem along the route. Completion opens a repeatable work board, pays the first AvenBits reward, and gives a reason to return to the shop. The city's people become useful acquaintances before any of them become mission informants.

**05. The Last Ride Home.** After the event, Sol needs a ride from the waterfront. A short detour and an unhurried conversation reveal their interest in the harbor's changing community. The player can be warm, awkward, funny, or reserved without being scored as the wrong personality. End at an overlook or quay bench. This is the first shared memory, with no automatic romance. The ordinary ride and conversation stay in the public world: nearby players remain visible, and Sol's movement follows the shared NPC availability rules.

### Act II — A life worth protecting

Story period: the following weeks. Main places: the harbor block, auction yard, one residential street, and the bluff road. Emotional movement: possibility becomes belonging.

**06. The Regular Route.** Deliver to three recurring businesses. Each visit offers a small decision, such as helping a shop finish loading or keeping an appointment elsewhere. The choices affect later conversations and optional work, not access to the main campaign. A storefront that quietly closes gives the first background sign of pressure on the neighborhood. The work teaches junctions that will matter later.

**07. Harbor Weekend.** Help Sol and the neighborhood prepare a meet: move supplies, test the route, and help Dev with arrivals. Sol has their own responsibilities and asks the player to keep a promise. A quiet conversation afterward can begin a date or deepen friendship. Introduce the local reporter during the event so later evidence has a person attached to it.

**08. A Room Above the Shop.** A modest rental becomes available through honest earnings. Moving a few belongings gives the player and their close contact time to imagine a future. The residence provides a bed, personal decoration, and a secure parking entitlement. Accepting the lease is optional; the free garage space remains available, and the main story does not require a housing purchase.

**09. Win It Twice.** Ren challenges the player on a familiar course under different conditions. A win brings satisfaction, but a clean loss can still earn respect. Dialogue recognizes improved driving and the opening result. The reward is a new event invitation and the option to invest in a starter adjustment. This is the moment the player begins to feel established instead of merely lucky.

**10. A Favor Without a Price.** Nico stays late to help a customer who cannot pay much. The player contributes time or parts toward the workshop's unfinished restoration. Sol helps in their own way. A Breakwater representative then offers to make the shop's financial problems disappear. Nico's discomfort is visible before the terms are explained. The player's gratitude now has an ongoing, tangible project.

Before the crisis, require several authored, reciprocal scenes with the chosen close contact: a kept promise, a personal disclosure, and a disagreement or problem worked through together. Gifts and repeated dialogue clicks cannot substitute for them. A specific NPC is chosen as this chapter's anchor; the game never kidnaps another player or automatically targets whichever romance score is highest. Their public conversations and dates remain visible to nearby players. Bind the later crisis to an explicitly admitted scene where that NPC's captivity is coherent; do not remove or duplicate the public actor independently for each viewer.

This is also where the optional AE86 delivery, Lake Aster, and nighttime crew quest chains open. A mountain job can follow mission 06; the first lakeside outing and night meet can follow mission 07 or 09. They provide more ordinary time together without becoming prerequisites for the rescue. Their later return scenes can play during the recovery or epilogue.

### Act III — The price of refusing

Story period: pressure builds, then one continuous night. Main places: the garage, familiar streets, and a small harbor depot. Emotional movement: disbelief becomes urgent commitment.

**11. An Offer with Conditions.** Breakwater wants Nico to sign off vehicles and records they know are wrong. Nico refuses. Sol's event footage and community interviews connect several forced closures to the same company. The player helps compare the clues and bring an affected worker to a meeting. The threat follows from choices and evidence; it is not a random kidnapping that could belong to any game.

**12. The Empty Passenger Seat.** Sol misses a promised meeting. An interrupted message shows they are being forced to retract a recording and identify the people who helped them. Their captors want cooperation, which creates a credible window for rescue. Sol leaves a deliberate, incomplete clue. Starting this mission clearly begins a focused story episode; the phone stops promoting optional daily chores during it. If the disappearance contradicts the public NPC's current state, admit the affected beat as a declared pivotal or earlier-story scene. Only the incompatible part needs that separation; it is not a reason to privatize the preceding relationship or ordinary city questing.

**13. The Wrong Desk.** The player calls the harbor police. An apparently helpful official asks for details, but a threatening follow-up repeats a detail shared only in that report. The case is abruptly reassigned or closed. This demonstrates a compromised channel. An earlier honest contact warns that help must come from outside the local command. The player tries an ordinary solution before deciding they cannot wait for it.

**14. Our Kind of Map.** Nico and Inez help the player assemble what they already know: delivery destinations, the relevant depot, approach roads, and the location Sol indicated. Choose a route, a vehicle, and two support assignments through a compact map and controller-friendly cards. Required equipment is supplied. Earlier favors can add helpful options, but a player without perfect relationships still receives a viable plan.

**15. Bring Them Home.** Enter the depot through an authored quiet route or a direct confrontation. Sol has already helped another detainee and created part of their own escape opportunity. Their actions open a route the player could not create alone. Reach the car, then drive the familiar quay and bluff roads under pressure. End with everyone safe. The rescue closes within this episode; there is no mandatory delivery grind between locating Sol and bringing them home. The captive-NPC scene, destructive escape, or earlier world version can justify a bounded instance when they conflict with the public city. Keep approach travel, research, and preparation shared wherever their story state is coherent, and return to the shared world at the declared end. Do not show the same public Sol as both free and captive to different nearby players.

Use resumable checkpoints throughout missions 12–15. Any tension clock runs only during the active scene. Disconnecting or taking a break does not harm the captive, delete evidence, or charge a fee.

### Act IV — People who stay

Story period: recovery over the following days and weeks. Main places: established shops, the auction yard, a restricted archive or depot, and Harbor Exchange. Emotional movement: private loyalty becomes collective resolve.

**16. Keep the Engine Running.** Return to ordinary life long enough to feel what was protected. Share a meal, repair the car, and listen. Sol can be grateful and still disagree with the player's methods. They choose whether and how to help expose Breakwater, with boundaries the player must respect. The workshop resumes work. Open activities return once the immediate threat is contained.

**17. Witnesses with Wheels.** People met through deliveries now need help reaching safe meetings. Dev identifies legitimate auction records that contradict Breakwater's story; Inez introduces an affected business owner. The player transports people and documents using known streets. Earlier kindness adds trust or route information. An honest investigator explains what corroboration is still needed, giving the investigation a clear purpose.

**18. Night Shift.** A restricted facility contains the missing record. This is the first larger mission built around reconnaissance, support roles, readable patrols, and alternate approaches. Authored interactions can affect local lighting, camera coverage, doors, and alarms. Surveillance clips and proof of wrongdoing are different mission objects, so clearing one does not erase the other. A noisy escape remains possible and changes the response rather than instantly failing the entire campaign.

**19. No More Borrowed Time.** Finish Nico's restoration and help secure the workshop's future. The project accepts a total 3,000 AVB contribution or an equivalent chain of practical favors; all money, parts, and authored work from mission 10 count toward the remaining goal. The payoff is a shared drive and a workshop key, not a debt notice. In a later support scene, the player can lend Nico their own car, reversing the first act's gesture. Choosing an alternate vehicle preserves any sentimental favorite.

**20. Chain Reaction.** Corroborating records reach the reporter and outside investigator. Breakwater loses the ability to quietly pressure one shop at a time and accelerates a final move involving harbor contracts and displaced witnesses. The antagonist changes plans because the player achieved something. The next objective is to protect people and get the final proof into trusted hands before it can be buried.

### Act V — The life you choose

Story period: a major harbor weekend, followed by a later epilogue. Main places: the first circuit, the Exchange, the waterfront event, and the player's current home. Emotional movement: defiance becomes a chosen future.

**21. The Home Stretch.** A community race returns the player to the beginning on different terms. They are now someone the crowd recognizes. Race for the neighborhood's event and remember why cars mattered before the conflict. Ren can cooperate as a professional rival. Winning provides a sporting reward; losing does not prevent the final operation. The event creates the public gathering around which the next missions unfold.

**22. Everybody Has a Route.** Assign the people who offered help: a driver, a spotter, a mechanic, and a witness liaison. Optional hired support fills missing roles at a clear fixed cost, and the mission supplies a baseline crew. Each assignment appears in a readable overview. The player chooses who travels with whom and which route they personally drive. Prior relationships change the texture and assistance available, not whether the finale is possible.

**23. Let the City Hear It.** Deliver the available witnesses and proof to the public event while allies protect separate objectives. The player drives between the harbor's stacked routes; Sol actively presents or corroborates what they know. The reporter and investigator handle publication and custody through authored scenes. Earlier evidence choices determine how strong this public case is. Once published or secured, those facts stay established. The tension is keeping people and proof together, with driving and teamwork at the center.

**24. What We Take Home.** Ward offers a private deal about further cooperation while someone the player can help is put in immediate danger. The protagonist can chase revenge, prioritize rescue, or hold a risky line that protects the people and obtains additional testimony if earlier preparation supports it. Previous conduct influences who trusts them and what help arrives. The deal cannot undo facts already published in mission 23. There is no single last-second morality button that erases the rest of the campaign.

**25. A Spare Key.** Time passes. Some officials and contractors face consequences; the city still has problems. Nico's workshop is active again. Return to the first road in the first car if it is still owned, or another chosen vehicle. The final intimate scene happens in the player's actual residence, including a modest rental, using its established access rules. Privacy here follows the chosen residence rather than a blanket rule that romance requires an instance. Giving someone a spare key expresses a life earned together. Finishing the campaign opens a first-property opportunity; it does not fabricate a luxury home or force a purchase.

### Ending variations

**A life protected.** People are safe, the evidence survives, and the community can resist the network. The player remains morally complicated, but the people closest to them recognize restraint as part of loyalty.

**The truth, with scars.** The network is exposed after a loud, damaging approach. Repairs, difficult conversations, and a more cautious neighborhood appear afterward. The campaign remains complete and ordinary play remains available.

**A private victory.** The immediate loved ones are safe, but earlier evidence choices left a weaker public case and revenge or a private bargain limited further cooperation. Facts already published remain public. The harbor remains under pressure and later restorative quests can recover some trust. Relationships respond through dialogue and choices rather than a surprise removal of the player's possessions.

## 5. Let the 3D world tell the timeline

| Place | Early meaning | Later use and visible consequence |
| --- | --- | --- |
| The same authored garage | Nico lends a car; the player has a borrowed corner | Personal keepsakes, more visitors, recovery scenes, and a workshop key; preserve the same garage asset and arrival/departure continuity |
| Quayside Circuit and amber gantry | The first chance and first owned vehicle | Ren's rematch, community event, and final sporting return; a public event can schedule visible closures, spectators, detours, and reopening |
| Inez's block and Dev's auction yard | Work, parts, gossip, and affordable finds | Witness introductions, documented vehicle histories, shops recovering or remaining under pressure |
| Dockside night meet and drag avenue | An unknown driver arrives in a modest car | Recurring crews recognize the build, the GT-R and Charger owners return, and racing friendships become optional campaign support |
| Harbor Exchange | Delivery routes and a view of a functioning city | Viaduct, ground streets, and trolley underpass offer distinct routes; navigation must use the correct level |
| Bluff road and tunnel | A quiet outing and a beautiful reveal | Familiar driving under pressure and a peaceful epilogue; distant skyline remains a later expansion |
| Aster Ridge and Lake Aster | Downhill tofu work, a lakeside outing, and FR-S practice | Closed-course grip and drift challenges, a lake invitational, and a return drive with changed relationship dialogue |
| Player housing street | Rental aspiration and moving day | A saved parking place, visits, furniture, and eventually an owned home; personal changes belong to the resident's state |

Return to the same places with different occupants, dialogue, signs, sounds, and time of day. A bench is first a place to talk, later a missed meeting, and eventually somewhere the pair can sit safely again. Keep a few motifs, especially keys and the first car, and let their meaning grow through play.

### Shared scenes, contested objectives, and justified instances

The city remains public while people pursue different quests and relationships. Other players can be present, help where an objective allows shared credit, compete for a limited opportunity, or arrive after somebody has already taken it. Claims and respawns are designed parts of the world, with readable availability and the eligibility rules defined in [Quest pipeline](QUEST_PIPELINE.md). Competition for an objective does not automatically authorize PvP, disruptive contact, or damage to another player's possessions.

| Story step | Default world treatment | What another player can experience |
| --- | --- | --- |
| Q04 delivery, Q06 work route, and ordinary dailies | Shared public roads, businesses, and destination NPCs | See the courier, pursue other work nearby, and receive credit only under that objective's declared rules |
| A limited parts pickup, a particular roadside job, or a ready tofu order | Shared contested objective when explicitly authored that way | Another eligible player can take it first; the next attempt waits for respawn or later availability, or chooses another job |
| Q05 ride, Q07 conversation, dates, and ordinary NPC romance | Shared location and a coherent public NPC action; personal relationship history | See the outing and the surrounding players; use the NPC's next available interaction rather than a hidden duplicate |
| Q02 Rookie Cup, N2 drag, and ordinary circuit events | Prefer a scheduled public event with visible entrants, spectators, and consistent rules | Join an eligible heat, watch, encounter a signposted temporary closure, or wait for the next opportunity |
| Q13 calls, Q14 research and preparation, and public facility objectives | Shared wherever their physical and narrative state is compatible | See players at work; authored alarms, outages, and objective depletion can affect nearby questers according to the event rules |
| Q12 disappearance and the affected part of Q15 rescue | A bounded scene can be instanced when personalized captivity or an earlier world state contradicts the public scene | Public NPCs and geometry remain coherent outside; admitted participants see the declared story version and return afterward |
| Replaying the origin or an earlier damaged/repaired neighborhood | A historical scene only for the part that requires the older version | Other players retain the current shared city; completion preserves present-day career records |

A public authored event can temporarily close a road, change a room's lights, trigger an alarm, or consume an objective, affecting nearby players as well as its initiator. Its scope, duration, recovery, and navigation/collision changes must agree for everyone in that world. Players need a readable detour or temporary wait where appropriate. Public changes do not grant arbitrary permission to destroy another player's home or possessions. [World design](WORLD_DESIGN.md) governs these effects and their limits.

Personal campaign outcomes change records, relationship responses, and owned spaces. Changes to shared shops, roads, or NPC activity use the authoritative public state; they do not silently produce conflicting physical versions for neighboring players. A story beat that requires a previous city state declares an earlier version and limits separation to that necessary scene. The private menu garage remains its established private room, not a template for every quest location.

A bridge above a road is not a junction. Mission destinations need a transport layer, arrival point, and permitted approach. Authoring a new tunnel or changing a street should update driving lanes, navigation, collision, and mission reachability together. A live mission uses a consistent world revision; material route edits are validated before that revision is admitted to play. Public events must also update the shared route state coherently. The technical requirements live in [World design](WORLD_DESIGN.md) and [Quest pipeline](QUEST_PIPELINE.md).

## 6. Racing references and signature driving quests

Use recognizable racing traditions to give each activity a personality. Street Racing Syndicate leads the reference hierarchy, reflecting the requested childhood influence. Its [publisher description](https://store.steampowered.com/app/292410/Street_Racing_Syndicate/) emphasizes customized cars, aftermarket parts, cash and street reputation, repair bills, and city and circuit events. Avensky's adaptation makes the player care about a particular build and the people who recognize it.

The day establishes a livelihood; the night gives the same people ambitions and rivalries. Nico prepares cars, Inez knows who needs a part, Dev finds affordable projects, Ren competes, and Sol documents the community. The player eventually recognizes a familiar lineup of cars before seeing the owners' names.

The references below guide atmosphere, progression, and challenge structure. Avensky supplies its own businesses, dialogue, rivals, and geography. The GT-R-versus-Charger pairing is an original requested Avensky event; its presentation draws on tuner-versus-muscle racing culture.

### Racing game influences

| Inspiration | Reference point | Avensky application |
| --- | --- | --- |
| [Street Racing Syndicate](https://store.steampowered.com/app/292410/Street_Racing_Syndicate/) | Custom cars, street reputation, money, damage, and city racing | The central car-life loop: earn, improve, arrive at a meet, become known, and keep a personally meaningful build |
| [Need for Speed Carbon](https://s204.q4cdn.com/701424631/files/doc_news/2006/06/1/314431.pdf) | Crews, rival neighborhoods, car classes, and canyon competition | Distinct local racing groups; dramatic introductions and tuner-versus-muscle matchups; a later ridge rivalry |
| [Midnight Club Los Angeles](https://www.rockstargames.com/games/midnightclubLA?id=39) | Urban street racing, tuners and muscle cars, and customization | Drive to meets, learn connected city routes, and recognize neighborhoods through their roads |
| [Gran Turismo 7](https://www.gran-turismo.com/us/news/00_1796083) | Sector learning and short driving challenges | Master a corner or tunnel section, then join the full lap; separate grip and drift achievements |
| [Forza Horizon Stories](https://forza.net/news/forza-horizon-5-road-to-mexico-october-update) | Driving objectives introduce characters and places | Short replayable outings about restoration, work, friendships, and shared memories |

### Film and television influences

| Inspiration | Reference point | Avensky application |
| --- | --- | --- |
| [Initial D](https://media.toyota.co.uk/toyota-creates-manga-inspired-gt86-initial-d-concept/) | AE86 mountain driving and tofu deliveries | The morning delivery chain, with a familiar route and an ordinary job that develops skill |
| [MF Ghost](https://mfg-anime.com/news/detail.php?id=1113228) | The 86 GT and Ashinoko GT racing | The requested FR-S lake circuit, technical sectors, and a modest coupe's sporting ambition |
| [Wangan Midnight](https://www.b-ch.com/titles/9400/) | Tuned project cars and expressway rivalries | A viaduct night event and a recurring owner whose difficult project car has a personal history |
| [The Fast and the Furious](https://www.universalpicturesathome.com/movies/the-fast-and-the-furious) | Los Angeles racing rivalries and a dominant local driver | A theatrical night-meet arrival and the emotional stakes surrounding the original GT-R/Charger showdown |
| [Tokyo Drift](https://www.universalpicturesathome.com/movies/the-fast-and-the-furious-tokyo-drift) | A newcomer must learn to drift | A patient mentor, visible improvement, and a controlled tandem exhibition |
| [Ford v Ferrari](https://www.20thcenturystudios.com.au/movies/ford-v-ferrari) | Driver and designer develop a car for an endurance challenge | Nico and the player test, adjust, and prepare a car together; crew work matters at the finish |
| [Top Gear](https://www.topgear.com/car-news/top-gear-tv/cheap-car-challenge-and-maserati-mc20-new-top-gear) | Inexpensive-car purchases and reliability challenges | A fixed-budget outing in imperfect used cars, with practical tasks and personality-driven humor |
| [The Grand Tour](https://www.aboutamazon.co.uk/news/entertainment/the-grand-tour-final-episode-jeremy-clarkson-richard-hammond-james-may-memorable-moments) | Friends take personally meaningful cars on a memorable journey | A later road trip with Nico and a close companion, ending in a photograph displayed at home |

### Nightlife chain — A Name After Dark

Begin with a small recurring meet in the dockside block. Three local groups can have different tastes: budget workshop builds, precise ridge driving, and tuned muscle or import cars. Their members have ordinary jobs and opinions. Club standing is a reputation state, separate from spendable money and personal affection.

**N1. Names Under Neon.** Inez sends the player to deliver a part at a night meet. Walk among distinctive cars, meet a few returning faces, inspect a build, and enter a short beginner challenge. Someone recognizes the player's first car and asks what they plan to do with it. The reward is a return invitation and a new social place. The first arrival should feel slightly intimidating; later arrivals should feel familiar.

**N2. Two Kinds of Thunder.** A Nissan GT-R owner and a Dodge Charger owner arrange a street-drag showdown on the industrial avenue. A driver cancels, and the player is invited to take either supplied car. Play the arrival, preparation, brief practice, staging, and launch; use the requested pair as a memorable encounter rather than an expensive ownership gate. The event has a visible finish, a stopping area, and controlled spectator and traffic positions. It can run as a scheduled public event: other players can watch or seek an eligible seat, and a claimed seat may require waiting for the next heat. Choose exact generations and event tunes during vehicle validation, then allow either car to win through play.

The opening shot follows the player through the crowd toward the two cars: a deep exhaust pulse from the Charger, the GT-R answering across the lane, phone screens lighting faces, and a familiar contact leaning against the barrier. Keep manual shifting optional. Reaction, valid staging, and the selected control mode should be readable, with no mandatory real-world setup knowledge. A clean loss creates a rematch and an honest conversation; it does not delete the player's starter.

**N3. Built for the Night.** Nico helps prepare the player's own starter for a crew event. Choose an affordable change suited to the challenge, test it, and add a recognizable visual detail. The story celebrates a coherent build and its driver. After the event, help a novice with a problem the player once had. The player is becoming the person who gives someone else a chance.

**N4. The People in the Pits.** After mission 16, return to the meet. People notice the player's absence and remember what they did before the crisis. Enter an event while arranging optional transport, workshop help, or witness introductions. Those relationships can improve support choices in mission 22. The campaign's baseline plan remains viable even if the player has never completed the night chain.

Place N1 after mission 06 or 07, N2 after mission 09, and N3 in Act II's open period. Keep N4 after the rescue. Winning street respect can invite the player into more social situations; friendship and romance still require reciprocal choices and authored scenes.

### More character-driven outings

**Let It Slide — Tokyo Drift influence.** Ren introduces a drifting specialist. Learn on a wide practice pad, link a short sequence of bends, then enter a tandem exhibition. Let the mentor react to improvement and persistence. Reuse the drift evaluation developed for the AE86 chain, with a different social purpose.

**Built to Finish — Ford v Ferrari influence.** Nico and Inez help develop a modest endurance entrant. Diagnose a weakness, compare two setups in a shakedown, then race as a team. The preparation choice is speed versus reliability within the game, with clear feedback. Name the mechanic, parts supplier, and driver in the event's closing celebration so the victory belongs to the crew.

**Three Cars, One Budget — Top Gear influence.** Dev provides a fixed fictional budget and a small set of readable used-car listings. The player, Nico, and another contact choose different cars and complete a cargo task, an uphill stage, and a touring challenge. Funny dialogue follows actual problems. Finishing and helping a stranded friend can matter more than one fast sector. Start as an event loaner format so it does not consume a player's housing savings.

**The Car That Keeps Coming Back — Wangan Midnight influence.** An expressway regular keeps rebuilding a temperamental project car. A test drive, a conversation in a service area, and a later viaduct run reveal why they cannot let it go. The protagonist can encourage a reliable build and help preserve what matters to its owner. The car becomes a recognizable recurring presence.

**The Long Way Home — The Grand Tour influence.** In a later quiet chapter, take Nico and a chosen companion on a trip through the lake, ridge, and harbor. Everyone brings a personally meaningful car or an accessible loaner. Small complications, jokes, and stops carry the event. End with a photograph on the player's wall. This gives the campaign somewhere warm to return after the darker acts.

### AE86 chain — Before the City Wakes

Inez introduces the player to Aster Kitchen, an original neighborhood food business. Its owner lends an AE86 for a morning tofu run from the ridge to the lake's breakfast cafes and the harbor market. Warm kitchen light, a quiet engine, mist below the road, and a city beginning its day establish the mood. The car is a job loaner, so the chain does not require buying a classic first.

**T1. Tofu Before Sunrise.** Collect the order and learn the downhill route with a forgiving delivery window. Cargo condition and arrival matter. The driver may use a clean grip line or a controlled slide where the game's handling supports it; the delivery does not automatically award points merely for being sideways. The shop owner becomes a recurring person, and successful deliveries open legitimate repeat work.

**T2. Every Corner Counts.** Ren recognizes the route and invites the player to a scheduled closed-course practice period in the shared world. Choose Grip Line for fast, consistent sector times or Drift Line for controlled slides through marked zones. The first gives the user-requested maximum-cornering challenge; the second delivers the downhill drifting fantasy. Each has its own personal best and medals, and either can complete the story step. Cargo is replaced with a practice load during the exhibition.

**T3. The Regular.** Take a varied order with an optional extra stop, or ask a trusted contact to cover it. The challenge brings timing, driving, and small decisions together. A clean run earns a regular contract and an Aster Kitchen cosmetic. Later, the proprietor remembers the player's reliability and can provide an optional introduction during the investigation. Completing the chain can also open a future AE86 purchase opportunity; it does not silently grant another free starter.

The route descends from the ridge kitchen through wooded switchbacks, passes a short rock cutting and a broad practice hairpin, then follows the lower shore toward the breakfast stops. A separate return road reconnects to the harbor. Public delivery and closed-course practice share the scenery but have different advertised event rules and traffic states. Course access can be controlled for a public event while spectators and nearby players remain present; closing a course is not an automatic instance request.

**Score the driving the player actually performed.** Delivery scoring uses order condition, completion, and a reasonable time window. Grip scoring uses valid sector time, consistency, and clean passage. Drift scoring uses controlled angle, movement through marked zones, and recovery without contact. Do not reward wall impacts as peak cornering, stationary spinning as drifting progress, or hidden speed boosts for selecting a style. On the HUD, show a small cargo bar, the next stop, and the relevant score; detailed telemetry belongs in the replay.

### FR-S chain — The Long Way Around

Lake Aster is a provisional original district beyond the harbor's bluff. The FR-S route follows the lake, enters tunnels cut through projecting rock, emerges beside the water, climbs to an overlook, and loops back toward a small paddock. The road stays above the waterline. Tunnels pass through the shore's rock rather than becoming an unexplained underwater road.

**L1. A Road Worth Taking.** Collect a part from a lakeside workshop with Sol or another supported companion. The first tunnel exit reveals the lake. There is time to stop, talk, and take a photograph. This is how the player discovers the circuit's geography before a timer turns it into a test.

**L2. Aster Lap.** An organizer supplies an FR-S for practice and a qualifying lap. First learn the shore sweep, the tunnel approach, and the hillside return as short sections, then join them into one lap. The basic pass is accessible; optional medals and personal bests reward mastery. Owning an FR-S can later let the player bring their own eligible configuration, but ownership is not an entry requirement.

**L3. Same Road, Different Life.** Enter the Lake Aster Invitational after the earlier practice, with a later chapter variant available during recovery or the epilogue. Ren participates, the neighborhood watches, and the companion's dialogue recognizes the relationship's history. A standard event can use matched FR-S cars; a later underdog variant can feature faster straight-line rivals after the handling balance is verified. A finish advances the outing; winning adds the sporting reward. The closing drive is quiet again.

| Lake sector | Driving purpose | Visual and sound identity |
| --- | --- | --- |
| Paddock and shore straight | Start, settle, and find a rhythm | Water beside the road, cafe lights, and open engine sound |
| Near-shore tunnel | A readable approach and enclosed section | Rock above the car, restrained lighting, and a short engine echo |
| Far-shore sweep | Sustained cornering and a visible exit | The lake stays in view beyond the barrier |
| Hill climb and overlook | Elevation changes and a technical section | A wide view of the loop the player has already driven |
| Second tunnel and waterline return | Rejoin the lake and complete the lap | Brief enclosure, then a water reveal and the paddock ahead |

The sporting mood can evolve from clear daylight to a later dusk or light-rain variant after visibility and grip are tested. Keep the shore edge and tunnel exit readable on a phone. The lake reveal should feel dramatic without making the player drive blind.

### Rewards and world integration

A tofu run counts as one eligible work activity and uses the proposed 400–600 AVB job range. The lake race uses the ordinary 450 AVB completion reward and up to 150 AVB for placement. A short drag heat receives a smaller reward budget based on the complete event's time; it does not pay a full ten-minute race purse for a few seconds of driving. These are alternatives within the same daily system, not additional daily currencies or stacked daily bonuses. Practice laps and repeat medal attempts give records and cosmetics under explicit one-time rules; they do not mint repeated story payouts.

The mountain, lake, and expanded night scene are later content milestones after the Harbor opening works. Verify the AE86, FR-S, GT-R, and Charger assets and handling separately; the documented BRZ flow can prototype a road but does not establish those exact cars as ready. Build the lake road, tunnel interiors, portal openings, barriers, lanes, and collision together. Check both portals for invisible walls, support gaps, and wrong-level navigation. Public race closures can affect nearby travelers; publish their scope, waiting period or detours, and reopening, with matching shared navigation and collision. Use a separate instance only when the event has a specific approved isolation need, as defined in [World design](WORLD_DESIGN.md).

## 7. Tactical freedom through readable game rules

Give the player three planning questions: what must happen, who needs protection, and how will everyone leave? Present the objective, optional benefits, and relevant costs through the existing visual language. Keep the detailed plan available without filling the driving screen with text.

| Mission interaction | Quiet use | Direct use and consequence |
| --- | --- | --- |
| Local power control | Temporarily changes a defined room or patrol state | A visible outage increases suspicion and can affect an optional objective |
| Camera coverage | Use a fictional interaction to suspend a marked feed | Shoot a destructible camera where the mission supports it; noise and damage raise the local response |
| Footage and records | Record, recover, copy, or selectively clear a specified mission object | A forceful entry may lose context or make a witness harder to reach; required clues always have another authored path |
| Covert support | Assign a driver, spotter, mechanic, or medic to a clear task | Hire a more forceful support team for an authored encounter, with visible costs and civilian constraints |
| Encounter route | Move through readable cover and wait for clear opportunities | Confront hostile guards and continue through an alternative escape state |

These interactions are bounded game mechanics with visible state changes. Camera damage does not magically delete stored proof, and a local panel does not switch off an entire city. A preserved original recording remains distinct from local surveillance. The UI makes the difference understandable before a choice matters.

Detection should move through understandable stages: calm, suspicious, alerted, searching, then reduced pressure where the scenario allows it. A mistake can produce a detour, a chase, or a changed conversation. The preferred quiet route makes it easier to preserve evidence, trust, and lower repair costs; avoid giving far more AvenBits for eliminating enemies. Detection alone does not select a worse ending. A disciplined direct approach can protect everyone and achieve the strongest outcome.

Do not grade casual phone players against tiny visual details. Use clear icons, readable sight indicators, controller focus, assisted targeting options where relevant, reduced-motion presentation, and resumable checkpoints. Optional challenges can reward mastery without blocking the story.

## 8. Money, daily life, vehicles, and houses

### Everyday AvenBits and existing Credits

Use **AvenBits (AVB)**, displayed as **500 AVB**, for legitimate work, road vehicles, road upgrades, operating expenses, and housing. The Bitcoin-inspired identity belongs to Avensky's fictional game currency, managed by the game server and intended for both play rewards and future store bundles. Keep the existing milestone Credits balance and its cosmetic uses intact, as defined in the [progression implementation](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/avenlab-server/src/alpha/progression.rs). There is no exchange between AvenBits and Credits in the proposed alpha design.

The current Inez delivery grants **500 AVB once**. Renaming the displayed currency preserves every saved unit one for one: the serialized `cash` field, integer amounts, stable career IDs, quest receipts, and grant identifiers stay unchanged. Existing Credits are unaffected. A returning player sees their existing balance under the new name; the presentation change never grants the delivery reward again.

The broader rewards and prices below are prototype balance targets, not additional implemented payouts or measured playtime. Measure earnings per minute including travel, queue time, contested-objective or respawn waits, failures, and routine costs before committing to these prices.

| Eligible activity | Target duration | Proposed AvenBits |
| --- | --- | --- |
| Parts delivery, roadside assistance, or workshop job | 8–12 minutes | 400–600 AVB |
| Completed sanctioned race | 8–12 minutes | 450 AVB plus up to 150 AVB for placement |
| Validated completed 3v3 match | Approximately 10–12 minutes, excluding queue | 450 AVB plus 150 AVB for a win |
| Optional daily, any three eligible activities | Across an ordinary session | 300 AVB once per daily period |
| First completion of a story mission | Mission dependent | Individually budgeted; often access, trust, or an item instead of AvenBits |

A representative 40-minute session assumes three activities averaging 500 AVB: 1,500 AVB income plus a 300 AVB daily bonus, minus 150 AVB routine expenses, leaves 1,650 AVB. Without that daily bonus, the same activities leave 1,350 AVB. The bonus is available once in a daily period, so multiple sessions on the same day cannot all assume it. These totals exclude optional purchases and recurring housing costs.

| Purchase or milestone | Prototype AvenBits cost | Whole 40-minute saving sessions |
| --- | --- | --- |
| Useful starter adjustment | 600 AVB | 1 |
| Substantial starter upgrade | 2,400 AVB | 2 |
| Contribution to Nico's project | 3,000 AVB | 2–3, or an authored work alternative |
| Rental move-in package | 3,500 AVB | 3 |
| Practical second vehicle | 8,000 AVB | 5–6 |
| Specialist road vehicle | 16,000 AVB | 10–12 |
| Desirable performance vehicle | 28,000 AVB | 17–21 |
| Modest owned home | 60,000 AVB | 37–45 |

The lower saving count assumes one daily bonus per session on separate eligible days; the upper count assumes none. Counts start from 0 AVB, save all net earnings, and round up. The home target is approximately 25–30 hours of earning before other purchases. That is a balancing hypothesis, not an acceptable grind by definition. Test whether it feels worthwhile and lower it if it delays the intended life fantasy.

### Future AvenBits store bundles

A later store can offer AvenBits bundles for the same spendable game balance. Bundle sizes, prices, checkout, fulfillment, refunds, and storefront support remain future work; the currency rename does not implement purchases. Keep ordinary earning and the zero-balance recovery path useful. Buying a bundle does not complete a quest, buy a relationship, duplicate a starter grant, or strengthen the existing 3v3 combat kits.

Fulfillment must be server validated against the payment provider's confirmed purchase, including the authoritative catalog product, quantity, charged amount and currency, payment status, account, and intended character career. Bind that destination when the purchase starts so changing the active character during checkout cannot redirect it. An immutable purchase receipt, uniquely keyed by provider and order or transaction ID, records the allocation. One transaction in the existing game database records the receipt, appends the grant, and changes the balance. Duplicate delivery notifications and client retries return the existing result. A checkout redirect or client-supplied amount is not proof of payment.

Before paid fulfillment launches, add an auditable AvenBits ledger that records each entry's origin: quest, race, daily, store purchase, or an explicitly linked adjustment. Preserve stable source event IDs, account and career identity, signed balance changes, and committed purchase state so reconnects, failed responses, and payment reconciliation cannot create or lose units. Introduce existing balances through a one-time opening entry that preserves their value and the existing reward receipts; do not fabricate historical purchases. Reconcile provider receipts against committed ledger entries, and represent refunds through idempotent linked reversals under a published policy. Keep that work in the established career database, with earned and purchased origins traceable even when the display shows one total. These are prerequisites for a future store, not claims about an implemented ledger or payment service.

### Dailies should support a routine

Offer one modest daily bonus for any three eligible activities. Three 3v3 matches, three work jobs, or a mixture can qualify. Keep ordinary rewards available afterward. There is no escalating streak, missed-day debt, forced PvP, or story-critical daily requirement.

Rotate familiar jobs with small authored changes: Inez needs a different part, a customer has repaired the car from a previous visit, Dev finds an unusual wagon, or a business the player helped adds a delivery stop. A job should reveal something about the neighborhood. Larger autonomous business growth can build on this later.

At zero AvenBits, the player retains a usable starter or free loaner, basic recovery, and a way to accept work. Mission-critical transport and rescue resources are supplied. Costs should create choices without trapping the player outside the game.

### Housing is a progression, not an entry fee

Start with the free workshop corner, then an accessible rental, then an owned modest home, then optional specialist garages or larger houses. A home gives parking, personalization, saved outfits, invitations, and relationship scenes. Guild premises remain a later expansion.

For the first housing pilot, use a one-time rental package while recurring rent is tested separately. Do not silently include indefinite rent in the savings example. Later public plots can have published upkeep or inactivity rules, but releasing a scarce location must preserve vehicles, furniture, purchased improvements, and a usable fallback residence. Playing in another city counts as activity; expansion travel does not end the player's existing tenancy. Avoid unlimited offline debt.

## 9. The first alpha milestone

Build missions 01–05 as a complete first chapter. Target approximately 45–75 minutes for a new player, then measure it. This alpha milestone proves the beginning of the larger vanilla game. The full campaign, the surrounding ridge and lake, and an attainable housing purchase path remain part of the intended base-game scope. Operational trolley service can follow when the world needs it.

The playable result is: create or select a character, depart the garage into the shared AVENSKY TECH Yard, meet Uri, accept the shop-car loan, earn the first AvenBits through Inez, take Nico's novice-race opportunity, own a starter, share a meaningful conversation, return home, and resume correctly after reconnecting. Carry the existing Inez receipt into that campaign sequence without repeating its payout. The separate 3v3 start grants its basic road vehicle once and preserves existing match kits.

The necessary foundations are authoritative race checkpoints and results; per-character quest progress; one-time starter ownership; an AvenBits ledger; durable authored relationship milestones; and clear handoffs from the private garage into the shared world, with separate admission only for justified story scenes. Extend the existing account and character persistence rather than creating a separate login or economy database.

Every grant needs a stable event identifier and one server transaction that checks eligibility, changes the quest state, and records its vehicle or AvenBits reward. Reconnection should resume a checkpoint. A repeated completion request should return the already-granted result. A client mission notification is presentation, not proof that money should be created. The authoritative design and claim/respawn semantics belong to [Quest pipeline](QUEST_PIPELINE.md); this story document does not define a competing implementation.

Keep race-prize selection, close-contact story binding, and monetary rewards scoped to stable character career IDs. Preserve saved outfits, vehicles, progression Credits, and existing social IDs. Implement any necessary migration explicitly.

### Acceptance checks for the first chapter

- A winning story-first player receives exactly one correct owned starter and one cup win bonus, including after disconnecting at the finish.
- A losing player can retry or take the restoration route without being stranded or charged a prohibitive cost.
- A 3v3-first player receives the basic road car immediately; the competitive role kits and their statistics remain intact.
- Returning from 3v3 to the origin does not duplicate vehicles, reset upgraded cars, or overwrite newer relationships.
- AvenBits, vehicle ownership, quest state, and story relationship milestones survive reconnecting and changing devices once server persistence is implemented.
- The garage departure reaches the admitted Harbor Gate revision with the same selected character and expected vehicle; failed admission remains recoverable.
- Race checkpoints and job destinations use the correct road level after world edits; a closed bridge triggers a valid detour or blocks a disconnected event.
- Ordinary work, conversations, and the first shared outing retain nearby player visibility; a personal quest or romance does not silently create a private copy.
- A declared contested objective can be claimed by another player first; the waiting player sees the intended respawn or availability state and cannot receive a duplicate completion reward.
- The public Rookie Cup uses consistent event rules, shared results, and readable next-heat availability. Failure does not remove the restoration route.
- NPC availability prevents conflicting public movements or simultaneous hidden copies during an outing.
- Any first-chapter historical replay states why it needs separation and returns the same career to the public world without applying old world geometry to nearby players.
- Every mandatory action works by controller and phone, and visible notifications remain subordinate to driving controls.

## 10. The vanilla game and future city expansions

### The complete base game

Treat Borrowed Keys as Avensky's first complete volume. The player begins with a borrowed key, establishes a legitimate living, protects the people who helped them, and earns the possibility of a home. The full 25-mission campaign, its ending variations, the initial night-racing community, and the ridge and lake driving stories belong to vanilla.

The home region comprises Harbor Gate and its neighborhoods, the Exchange and Quayside routes, Aster Ridge, and Lake Aster. Build this connected region around recognizable roads, shops, homes, and people. The city should feel familiar enough that a changed shop window or an empty parking space carries meaning. Further cities can expand the geographical scale later.

| Release scope | What the player receives | Completion boundary |
| --- | --- | --- |
| First alpha milestone | Q01–05, the opening race and starter routes, first paid job, relationship introduction, and alternate 3v3 entry | A dependable playable beginning with saving and reconnecting |
| Complete vanilla game | All five acts; vehicle and home progression; work and dailies; night meets; GT-R/Charger drag; AE86 deliveries; FR-S lake circuit; tactical missions; post-story life | The rescue and central conflict reach an outcome, Nico's repayment arc resolves, and A Spare Key closes the campaign |
| A city expansion | A distinct city and surroundings, local cast, complete new questline, driving identity, work, events, vehicles, and optional homes | Its own satisfying ending and an easy return to the same saved life |
| Shared game updates | Fixes, handling improvements, controls, accessibility, save compatibility, and competitive balance | Maintain the common game as its content grows |

The ending acknowledges the player's choices. A weaker public case can leave Harbor with further work to do, but the loved one's rescue and the immediate story are resolved. Any restorative follow-up needed to support a base-game ending remains available in vanilla. An expansion invitation appears after the peaceful ending, as an opportunity the player can accept later.

Housing ownership is attainable in vanilla. A player who finishes the story while renting still receives the appropriate ending and can continue saving afterward. The base game also supports repeatable work, recurring rivals, local racing, relationship visits, and the next newcomer who needs a chance. Credits can roll while ordinary life continues.

### What each expansion adds

Build each pack around one memorable city with its surrounding driving routes. Include a local lead with an ambition of their own, a complete campaign, at least a few recurring side stories, repeatable jobs and events, and a reason to visit after the main quest finishes. The seven-chapter outlines below describe narrative shape; final mission counts follow prototype and production scope.

Use a different driving rhythm and emotional question for each destination. New vehicles offer distinct experiences within tested classes. Local accommodation makes arrival practical, while buying another home remains an optional long-term goal. A pack can deepen existing driving and social systems before introducing any costly new handling discipline.

Recommended concept order: Vela City first, Cairnfall second, Sundrift third. Vela gives the user's Street Racing Syndicate influence a larger home. Cairnfall develops mountain judgment beyond the original tofu route. Sundrift gives Nico and the player's accumulated friendships a shared ambition. These are proposed content directions, with release dates, pricing, and final scope undecided.

### Expansion 1 — After Midnight

**City: Vela City.** A dense metropolis of stacked expressways, railway arches, apartment neighborhoods, waterfront avenues, and small workshops beneath much larger buildings. Each night meet has recognizable regulars. The opening journey moves from the intimate Harbor garage to a city where nobody knows the player's car.

**Reason to travel.** Inez connects the player with a builder seeking an independent driver for a city event. Sol has a separate opportunity to document the local car culture. A supported friendship version works equally well; the trip continues the relationship the player actually chose. Existing friends can visit without relocating their entire lives.

**Local lead and conflict.** Jun Reyes wants to establish a workshop and give their crew meaningful credit for its builds. A powerful promoter offers money and visibility while pressuring drivers into manufactured feuds and a public persona they cannot control. The player has to decide what recognition is worth. Jun makes decisions for their own crew and can challenge the player.

- **V01. Nobody Knows Your Car.** Arrive at a modest meet with a chosen owned car. Jun notices something specific about the build. A small task and a clean drive establish the first local connection.
- **V02. Under the Railway.** Help prepare a crew member's car, test it, and enter a neighborhood event. Practical help builds standing alongside race results.
- **V03. Two Lanes, New Rules.** Enter a tuner-versus-muscle drag exhibition with supplied cars. The Harbor GT-R and Charger owners can appear if their earlier chain was completed; the quest also works for a player meeting them here for the first time.
- **V04. The Name They Sell.** Receive an offer tied to a staged feud. Negotiate, decline, or accept and deal with the effects on trust. Sol and Jun have their own views rather than automatically endorsing the player.
- **V05. The Long Loop.** Learn an expressway event through separate practice sectors before the full run. A rival's troublesome project car opens a personal side story that continues after the competition.
- **V06. A Meet of Our Own.** Help crews settle practical disagreements and organize an event with clear rules. A fair sponsorship deal and a viable independent arrangement are both possible outcomes.
- **V07. Recognized.** Return to the opening meet. Familiar drivers now make room for the player. Jun's workshop has an outcome of its own, and the player chooses how much public attention to keep.

**After the story.** Return for rotating meets, workshop jobs, apartment visits, build showcases, drag exhibitions, and expressway events. The player's first car remains welcome. Fame, race results, and personal trust remain separate measures.

This pack develops the nighttime builds, money, reputation, and recurring competitors already established in the base game's Street Racing Syndicate-inspired chain. It gives racing and relationships a full adventure without requiring another abduction.

### Expansion 2 — Roads Above the Clouds

**City: Cairnfall.** A mountain city arranged across steep terraces: manufacturing streets below, a modern testing district above, and switchbacks, rail viaducts, tunnels, and smaller settlements between them. Its routes have a different rhythm from Aster Ridge's familiar delivery descent.

**Reason to travel.** Ren receives an invitation to a precision-driving festival and asks the player to come as a respected rival. Nico also has a connection with a local workshop. Any parts errand supports a new project or ordinary maintenance; the repayment completed in Borrowed Keys stays complete.

**Local lead and conflict.** Leona Vey is a local driver and civil engineer working to preserve dependable access between mountain communities. A landslide exposes years of deferred maintenance. A testing operator offers repair funding in exchange for exclusive road access. The offer has supporters and real benefits. Leona must demonstrate a workable shared-access alternative, and the player can help through driving and practical support.

- **C01. The Road Goes Up.** Arrive with Ren and complete a gentle delivery climb. Harbor experience helps, but the new roads demand patience.
- **C02. A Corner Has a Memory.** Practice grip and controlled drift on closed routes. Learn braking, rhythm, and the difference between confidence and overdriving.
- **C03. The Other Side of the Pass.** Complete a useful transport job for a workshop. Meet the residents who depend on the roads before arguing about their future.
- **C04. After the Thaw.** A storm closes a key connection. Join a checkpointed logistics episode along routes local engineers have cleared. Required transport is supplied, and the objective is dependable arrival.
- **C05. The Price of Access.** Hear both proposals, help Leona demonstrate staged repairs and shared use, and make the practical costs visible. Local people remain part of the decision.
- **C06. The Mountain Remembers.** Enter a multi-stage precision rally on validated routes. Finishing supports the event; stronger results bring optional sporting honors.
- **C07. An Open Road.** Revisit repaired connections after a narrative time jump. The outcome credits Leona, local negotiations, and the community's work alongside the player's contribution.

**After the story.** Mountain delivery rounds, staged rallies, hill climbs, workshop visits, and optional hillside housing create reasons to return. Weather changes are authored and readable; new surface physics require a tested handling prototype before being promised.

The character grows by recognizing limits and sharing responsibility. Helpful engineers and public services also broaden the world beyond the corrupt local command encountered in Borrowed Keys.

### Expansion 3 — Built for the Distance

**City: Sundrift.** An inland basin city connected to smaller settlements by broad desert roads, salt-lake shorelines, agricultural valleys, and an old endurance circuit. Changing light, workshop stops, and the distance between places create a more deliberate road-trip pace.

**Reason to travel.** Nico wants to enter the restored project car in an endurance event they have discussed for years. The original debt has already been repaid. This trip is a new shared ambition between friends who can now help each other.

**Local lead and conflict.** Ari Salcedo is an experienced team manager rebuilding a community racing program. A proposed event redesign favors expensive entrants, while smaller teams have to demonstrate a sustainable future. The player's own team faces a finite event budget, reliability problems, and disagreement about who carries responsibility. Ari expects young mechanics and overlooked drivers to receive real roles.

- **S01. The Car Nico Built.** Travel together, meet Ari, and inspect the circuit. Learn why this particular car and event matter to Nico.
- **S02. Everyone Has a Job.** Try short driving, preparation, and planning challenges. Assign roles that recognize each teammate's strengths.
- **S03. Three Cars, One Budget.** A friendly practical challenge introduces local competitors and settlements. Its event budget is supplied separately from the player's home savings.
- **S04. Fast Enough to Finish.** Test two game-defined setups with clear feedback about pace and reliability. Let players understand the trade before choosing.
- **S05. A Crew Under Pressure.** A failed shakedown creates disagreement. Repair the car and listen to the people working on it. Teammates can object without being treated as disloyal.
- **S06. The Long Race.** Complete an endurance event in resumable stints. Preparation, consistency, and teammates matter; a long mandatory uninterrupted session is unnecessary.
- **S07. The Photograph on the Wall.** Celebrate the actual result. Nico's achievement and Ari's program can have satisfying outcomes without first place. Bring a team photograph back to the player's existing home.

**After the story.** Team endurance events, practical driving challenges, touring jobs, workshop exchanges, and an optional property near the circuit continue the region's life. The final return to Harbor gives the player's home a new keepsake and a new conversation.

### One life across every city

- **Carry the same career.** Preserve identity, AvenBits, Credits, vehicles, upgrades, homes, furniture, relationships, and recorded choices. A new city does not issue a second starter entitlement or repeat a claimed origin reward.
- **Keep earnings coherent.** Use the existing AvenBits economy across regions. Compare net earnings per minute, including travel and required costs, so familiar Harbor jobs remain useful. The daily bonus is once per career per daily period across all cities. Budget new one-time quest rewards explicitly.
- **Make arrival and return practical.** Provide a first-trip allowance, temporary accommodation, parking, and any required non-saleable specialist loaner. A player with zero AvenBits can work and return home. Owning another property is optional.
- **Preserve home.** Travel leaves the player's existing residence and possessions intact. Activity in an expansion counts as activity for any future housing rules. Each city has a clear return route, and returning to Harbor remains meaningful after the credits.
- **Continue actual relationships.** Use calls, visits, shared outings, and dialogue that remembers earlier choices. Avoid automatically choosing a new partner or moving every old contact to the new city. Local leads retain their own goals and authority. Personal relationship records remain distinct from the shared visible NPC; cross-city visits follow the public actor's availability and travel rules.
- **Keep ordinary city life shared.** Expansion work, dates, racing communities, and eligible event objectives use the same public-world and contention policies as Harbor. Loading a different city is not a reason to isolate each quester. Only a specific incompatible scene or historical version justifies a separate instance.
- **Separate travel from story chronology.** A short travel introduction can serve both story-first and 3v3-first players. Local racing, work, and suitable side activities can be available before the base campaign ends. Sequel chapters that reveal its outcome open after Q25; traveling never auto-completes the origin or chooses an ending. Each expansion can follow vanilla independently of the others.
- **Protect competitive balance.** Expansion purchases, road cars, housing, and world wealth do not strengthen the existing Tank, DPS, or Support combat kits. Existing 3v3 participation stays usable without completing a new campaign.
- **Keep old saves usable.** Missing or unloaded city content must leave the saved career intact and offer a safe return to the home region. Shared updates maintain compatibility for vehicles and other owned items used across regions.

### Build the home region before the next city

| Development step | Playable outcome | What it proves |
| --- | --- | --- |
| First alpha chapter | Q01–05 and the alternate 3v3 start | A reliable beginning, rewards, ownership, and saved progress |
| Everyday Harbor life | Act II, paid work, friendships, purchases, and the first rental | A city worth inhabiting between missions |
| Signature roads | AE86 ridge deliveries, FR-S lake events, and the GT-R/Charger night chain | Distinct driving disciplines in the connected home region |
| Complete Borrowed Keys | Rescue, recovery, evidence, tactical choices, final acts, and post-story life | A complete reluctant-hero campaign with an attainable home |
| First expansion prototype | One Vela neighborhood, a travel handoff, one returning car, one local contact, and one event | The same saved life works in another city before that city grows |

Prepare a few seams now: stable city and quest identifiers, a common career record, region-specific quest and world state, and safe travel that confirms arrival before releasing the departure state. Each city can load separately; a continuous drivable world between every destination is optional. Preserve the established shared garage asset where that garage is used, and introduce regional arrival locations deliberately.

Core rewards and relationships should use the same authoritative systems in every region. A map revision must keep its quests, driving routes, collision, and elevation data consistent. These are proposed implementation boundaries; this treatment does not claim that intercity travel, city loading, or any expansion is already implemented. [World design](WORLD_DESIGN.md) and [Quest pipeline](QUEST_PIPELINE.md) own the shared-state and scene policies, [Character creation plan](CHARACTER_CREATION_PLAN.md) owns character continuity, and [World roadmap](WORLD_ROADMAP.md) owns delivery order.

## 11. Repository foundations and sources

Story-design reference baseline: Avensky/Avensky main at f69272f79491e07dbc1e5a1006819ee79676b474, inspected December 1, 2026. These are observations from that recorded code and documentation baseline, not a claim about the latest main, a new staging or device test, or implementation of the proposed shared-world policy.

The [repository instructions](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/AGENTS.md) require the shared garage asset and continuity of the selected actor and vehicle. This proposal uses that garage for the opening and later returns.

The [open-world staging guide](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/docs/STAGING_OPEN_WORLD.md) identifies Harbor Gate, Quayside Circuit, Harbor Exchange, elevation-aware transport authoring, and neighborhood frontage tools. It explicitly lists timed races, multiplayer traffic, passenger trolley service, and home ownership as future work. Hub queuing is also described as a planned update.

The [progression implementation](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/avenlab-server/src/alpha/progression.rs) starts Credits at zero, awards 5 at each tenth level and 25 at prestige, and prices existing paid skins at 50, 75, and 100 Credits. This is why AvenBits remains separate from that balance.

The [alpha mode documentation](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/avenlab-server/src/alpha/README.md) describes three-player teams with exactly one Tank, DPS, and Support. The origin race is separate from this competitive mode.

The [current contact definitions](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/frontend/src/game/social/conversationModel.ts) establish Inez, Dev, Ren, and Sol. Their expanded campaign actions here are proposals. The [social feature guide](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/frontend/src/game/social/README.md) identifies the NPC relationship book as local and server-owned relationship persistence as the next step.

The [mission presentation guide](https://github.com/Avensky/Avensky/blob/f69272f79491e07dbc1e5a1006819ee79676b474/frontend/src/store/missions/README.md) describes event-driven bulletins and explicitly excludes mission logic, scoring, and rewards. A complete quest authority must therefore be added alongside that presentation layer.

## 12. Opening and ending scene samples

### Opening — the borrowed key

The shutter rises just enough for amber harbor light to reach the floor. Nico is leaning against the car, turning a key around one finger. Outside, somebody tests a loudspeaker at the start gantry.

“They lost a driver,” Nico says. “I told them I knew one.”

The player looks from the key to the car. “You told them that before you asked me?”

“Thought you'd need less time to talk yourself out of it.”

The player can answer with confidence, humor, or an honest admission that they are nervous. Nico responds to the chosen personality, then sets the key in their hand.

“Bring it back,” Nico says. “The rest, we'll figure out.”

The scene hands control back before the door opens. The player climbs in, settles into the car, and drives through the shutter toward the same harbor they could already see.

### Ending — the spare key

The first car is parked outside, if the player kept it. Its old imperfection is still there beneath whatever they have changed. The city sounds ordinary again: an engine starting, somebody laughing down the street, a neighbor moving bins.

On the table sits a second key. Sol notices it but waits for the player to speak.

“I was going to make this sound more impressive.”

“You bought a place with a door that closes,” Sol says. “I'm impressed.”

If the player rents, the line recognizes the room instead. If the relationship is friendship, the invitation is to visit rather than move in. The scene belongs to the player's actual life.

The final objective is small: choose somewhere to drive together. No convoy is waiting. Nobody needs rescuing. For once, the destination is theirs.
