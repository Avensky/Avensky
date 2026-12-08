# Assisted Human Ledge Catch — Fall Risk & Reaction Window

This is a **separate system branch** built after PR #537, not a terrain or map-editing update. It extends server-side human swimming, wall grips, ledge hanging, corner transitions and fall damage without changing world assets.

## Mechanic

During only the first ~0.5 seconds of actual downward falling motion, the human controller can automatically catch an **authored, fixed, walkable ledge** if the avatar is already facing or moving toward the wall. The server checks a real two-height vertical surface, an unobstructed body capsule, a dry fixed top behind the wall, and that the edge is physically within the character's reach. It never chooses a landing from visual-only meshes or from client-reported wall coordinates.

Catching **does not move or teleport** the player onto the roof: it converts the falling character into the existing **hanging** grip at its real physical position, subtracting 2.75 seconds of grip stamina. A HUD message gives a little over half a second to **hold Jump** and take control. Then hold W/forward to pull up onto the genuinely safe ledge, shimmy, or use S/back to downclimb. The normal Rapier capsule and existing mantle clearance rules still apply.

Without a timely Jump hold, the character releases and falls. The system allows only **one auto-catch per airborne spell**, and deliberate release locks out an automatic re-grab until the character has actually recovered on stable ground. It cannot be farmed for repeated falls or used to refill stamina midair.

## Explicit fall danger

An assisted grab is refused when:
- Falling slower than 1.45 m/s or faster than **8.75 m/s**; this explicitly preserves deadly long-building falls.
- More than **31 consecutive early-fall physics ticks** have elapsed.
- Grip reserve is below **4.75 seconds**.
- The character has already used assistance in this fall, just released a wall, is dead, swimming, mounted in a car, or is within the re-grab cooldown.
- The target is a painted/no-collider ledge, an endless wall with no supporting roof, a moving roof/collider, an unreachable platform, or a blocked/occupied capsule.

The server retains existing 100-HP impact health and safe-respawn logic. The assist changes only a permitted *short* fall near a genuine ledge. Water remains a separate swimming mode; no fall-damage bypass occurs when a high-speed fall hits a solid walkway.

## Server protocol and presentation

Only the server maintains the early-fall timer, one-catch-per-fall flag, grip reserve, deadline, and lockout. Clients receive an optional bounded **catch_seconds** number in existing human actor frames; impossible or forged values are rejected. The existing hanging animation displays the catch, with a short visible timer. No animation clip grants movement, rescues an otherwise fatal fall or changes persistent world records.

## Validation

Rust unit and integration checks cover a real fixed rooftop with adjacent wall, wall without roof, too-distant face, too-low/too-high fall speeds, expired fall window, too-low grip reserve, grace-period expiration, holding Jump in time, intentional release with no recatch, and stable-ground recovery before eligibility returns.

Frontend tests use **Vite SSR-transformed modules** for the traversal animation suite (native Node does not resolve extensionless internal TypeScript modules), and the mounted HUD input test checks the assisted reaction timer and invalid server snapshot rejection. Existing swimming, wall climbing, fall damage, corner and NPC tests remain in the required checks.

**Dependency:** #527 swimming → #528 wall climbing/fall damage → #531 ledge hanging → #534 convex corners → #537 inside/curved walls → the new assisted-catch PR. Do not merge or claim staging deployment until all current-head CI checks pass and an actual live ledge test succeeds. No map regeneration occurs in this branch.
