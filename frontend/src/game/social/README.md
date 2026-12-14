# Social menus

SocialPanel owns tabs/status and one in-flight command. WorldsPage, PeoplePages
and InvitationsPage render server state and submit named actions through the one
socialClient request owner. No component decides permissions, edits authoritative
memberships or spawns physics. navigation.ts hands a joined map to the existing
garage. invitationLinks.ts only handles public world codes. useFormNavigation owns
controller form focus; the shared text keyboard has routing priority.

See docs/SOCIAL_WORLDS.md for scope, persistence, capacity and installation.

## Shared open world

An operator can create an unlocked, listed world from Worlds & social using an installed map. Its owner can read the World ID from the current-world card. Set that numeric ID as `VITE_OPEN_WORLD_ID` in the frontend environment and rebuild to enable Open World in the main menu. Use a separate world ID for each environment. The application confirms that the configured world is listed, unlocked, and suitable for free driving before offering the join button.

Open World takes players to the shared-world card. Joining uses the existing garage and server admission flow. Play still opens matchmaking directly. After leaving the hub, players can open Play or rejoin Open World from the main menu.

## Character conversations

Garage → Social → Contacts opens conversations with four NPCs. The server owns each active career’s contact history. Previous device-only entries remain visible as a read-only journal.
A fresh character starts as a stranger to all contacts. Rapport and rivalry grow
independently. Rapport opens flirting, and a reciprocated flirt opens the date
invitation. Characters differ in which topics and flirting styles they respond to.
An open relationship requires compatible preferences from every current partner.
Ending a relationship records the contact as an ex and keeps earned friendship and
rivalry. Stories display a sequence of thought bubbles tied to the spoken text.

The contacts include a parts shop owner and an auction host. When these NPCs get
in-world interaction points, use the same NPC IDs so a visit and a conversation
from Contacts share the same history. For future player pairs, use an
invitation and explicit acceptance for romance, allow either player to end it,
and keep outcome visibility between the two players. World reputation can track
shop or auction interactions independently of a contact's personal rapport.
Dialogue and animation can share authored story beats that specify the line, emote
and thought cue, with the character's selected voice used for playback.

### Catch up

Choose **Catch up** in Contacts to hear a character’s day. The active profile and character share one local calendar with the English-language radio shows. UTC date changes advance the authored chapters even across a long absence. Reopening the game jumps to the current shift without replaying every missed day. Solo calendar updates never grant rapport, rewards or mission completion.

Sol leaves a grocery job after a scripted robbery and starts either ferry or dispatch work, fixed for that career. Dev revives a family cinema. Ren reconnects with a parent through coaching. Inez’s night market advances only after a matching server-confirmed First Delivery. The public account is shared with radio. The personal ending is only heard in Contacts, according to the saved relationship.

This is a device-local story simulation. No background process runs while the game is closed. A job change updates the contact tile, story and broadcast. It does not move a 3D actor, change shared shop staffing or create new server quests.

### Shared Harbor dating

Inez and Ren each accept one active partner across the server’s Harbor. Dev and Sol accept compatible open relationships. The first eligible invitation committed by the server wins. Friendship, story missions and shop access remain available to everyone. The relationship toggle controls your own preference. It never changes an NPC’s boundaries.

**Catch up** renews a connection. Non-repeated rapport-building turns do too. Simply opening a tab or changing your dating preference does not. Contacts shows a check-in deadline in local time. **I’ll be away** adds a 30-day grace period from the time you tell a partner. A new conversation ends that break. Warning stages start after 7 and 14 days. Ren, Dev, Inez and Sol move on after 30, 40, 45 and 60 days respectively. A serious new admirer after 14 days of silence can shorten an exclusive relationship’s remaining time to seven days. They still need to ask again after a breakup.

A shared rumor about an exclusive resident can appear in Contacts or the six stations with DJs. It changes once after 24 hours and disappears after 72 hours, evaluated on the next server snapshot. Scripts only mention the fictional resident. No player names, messages or private breakup reasons are sent to other players. The daily job stories still run locally.
