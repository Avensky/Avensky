# Uri — Dorian character replacement

The first Dorian-based Avensky character is the visual replacement for **Uri**
at **AVENSKY TECH Yard**. It is a standing NPC presentation, with a fitted
slate shirt, dark trousers, brown belt, work shoes and chestnut hair. The owner
requested that this first version replace the current in-game Uri.

## Identity and runtime contract

The replacement retains `uri`, `quest-uri`, the existing dialogue and voice
takes, conversation ownership, loan record and confirmed key-handoff event.
It does not add a selectable player hero or migrate a saved career. Mara/Vesper,
Rook and other NPCs continue through their existing render paths.

`HubNpc` selects `HubUriCharacter` only for `id === "uri"`. The installed
release must include `/models/characters/npcs/uri/uri-dorian.v1.glb`; otherwise
Uri uses the supported lightweight avatar. The same fallback covers loading,
failed requests and a malformed or incompatible rig. A later hub entry may
retry a failed request. There is no per-frame retry loop.

The loaded scene is named `uri-dorian-v1`, with `userData.hubActorId = "uri"`
and `userData.npcVisualRevision = "dorian-v1"`. Use that marker to distinguish
the replacement from its fallback during a staging check.

| Contract | Export / behavior |
| --- | --- |
| Coordinates | Metres, +Y up, +Z forward, shoe soles at Y = 0 |
| Height | Approximately 1.80 m |
| Skeleton | Original 209-joint Dorian skeleton and bind transforms |
| Skinning | At most four normalized influences per runtime vertex |
| Face | 84 per-mesh morph targets, with canonical names for 46 distinct control families |
| `UriIdle` | Four-second standing loop |
| `UriTalk` | Four-second speaking gesture loop |
| `UriKeyToss` | 1.9 seconds; release pose at 0.25 seconds |
| Placement | Existing server-resolved NPC position and facing; no scene-root animation |

Animation is authored against Dorian's actual joint heads and rest basis. The
older avatar's shoulder rotations are not applied to this skeleton. The loader
checks required bones, clip names, finite joint tracks, toss duration, height
and grounding before using the replacement. It applies the relaxed idle before
the first visible frame, including with reduced motion enabled.

The toss samples the age of the already confirmed handoff. Loading partway
through resumes the current pose; an expired handoff cannot replay. The key
prop still follows the existing server-authored arc. Its origin is not a live
hand-bone socket. Ambient blink and jaw morphs accompany presentation; they
are not phoneme or audio-synchronized lip animation. No visual callback grants
a vehicle, reward or quest progress.

## Private source and fitting

The private build uses the owner's Dorian/SpyMan FBXs, matching face/body/hair
textures and purchased shirt-and-pants pack. The source inputs and all derived
commercial geometry and texture bytes remain outside the public repository.

- `SKM_SPYMAN_01.fbx` supplies the reference skeleton, head meshes, native
  `HAIR_COAT` hair and shoes.
- `SKM_SPYMAN_BODY(1).fbx` supplies the compatible full body. Its rest transforms
  match the reference skeleton. The similarly named alternate body is not
  substituted.
- Purchased shirt, trousers and belt are fitted to the body, then bound with
  transferred and normalized skin weights. Complete source garments remain
  in the private editable cache.
- Covered body polygons are removed from the runtime copy beneath the fitted
  garments and shoes. The original body remains in the private source assets.
- The native hair's UVs were compared against the alternate T-shirt hair;
  vertex/loop indices and every UV coordinate match. Matching opacity maps
  provide individual strands, with alpha cutout for hair, brows and lashes.
- The separate cornea shell is intentionally invisible in this first export;
  the opaque eye material provides the visible iris and highlight. Eye-look
  morph targets remain available.

The private build package retains the Blender master, fitted-clothing cache,
authoring scripts, material/UV checks, source-to-export reports and preview
images. The exported model requires no new geometry/texture decoder extension.
PNG maps preserve alpha cutouts. Texture resizing reduces the download and
decoded image budget; rig, morph names and clip timing are retained.

### Export measured on 2026-12-02

| Measure | Corrected source | Runtime export |
| --- | ---: | ---: |
| GLB bytes | 77,411,148 | 18,359,120 |
| Embedded PNG bytes | 69,711,501 | 10,724,489 |
| RGBA8-equivalent image storage, including mipmaps | 810,898,748 bytes | 206,918,972 bytes |
| Meshes / triangles | 13 / 92,062 | 13 / 92,062 |
| Skeleton joints / per-mesh morph targets | 209 / 84 | 209 / 84 |

The runtime file is 76.28% smaller. The image-storage estimate excludes mesh
buffers, framebuffers, driver allocation and the rest of the world; it is not a
physical-device memory measurement. Hair/brow/lash alpha images and the head
color image remain byte-identical. Geometry, UVs, weights, inverse bind
matrices, static transforms, material factors and morph names are unchanged.
All three clips retain their channel sets and duration. Resampled animation
parity across 24,831 comparisons had zero vector error and maximum quaternion
angle error of 1.63e-7 radians.

The runtime SHA-256 is
`858ee7d4c1758ca2597a47ed4383afd8e1234d6fc09604fa47e77715d21cd3d6`.

## Staging delivery

The source-safe [catalog](../../frontend/scripts/staging-uri-character.json)
pins the final GLB's SHA-256 and byte length. It is registered in the existing
[private staging catalog list](../../frontend/scripts/staging-private-asset-catalogs.json).
No character GLB or texture is bundled into the public frontend archive.

The dedicated [authorization workflow](../../.github/workflows/uri-character-upload.yml)
reuses `AvenskyStagingWardrobePublisher` through the existing reusable upload
workflow. It seals a fifteen-minute grant to the committed public recipient
certificate. The private key stays with the machine holding the export.

The [delivery command](../../scripts/assets/uri_character_delivery.py) validates
the local GLB header, size and SHA before decrypting the ticket. It validates
both exact destinations and the signed ownership setting before uploading:

- `staging/objects/<sha256>`
- `staging/objects/characters/uri/uri-dorian--<sha12>.glb`

Both downloads must match the actual catalog length and SHA-256. Signed URLs,
private keys and model bytes do not enter logs or GitHub artifacts. The staging
reader remains read-only; this change does not promote the asset to production.

From the private export machine after the catalog has merged:

```sh
python3 scripts/assets/uri_character_delivery.py send \
  /private/uri-dorian.v1.glb /private/private.pem /private/ticket.cms
```

## Verification and remaining limits

The focused frontend tests cover StrictMode/resource cleanup, valid and invalid
rigs, initial idle, talk/toss blending, late loading, expired gestures, reduced
motion, cache/morph isolation, failed loading and recovery. Existing Uri
prologue and controls tests cover the unchanged loan/presentation boundary.
Publisher tests exercise exact catalog/ticket matching and rejection before
network writes. The environment-isolation CI includes the new Uri renderer and
motion tests alongside the existing shared-yard checks.

The final export was loaded through the production `HubUriCharacter` and
`useAssetGLTF` components in a private Chromium 158 WebGL fixture. Its hash was
checked before and after loading. The scene reported `npcId: uri`, visual
revision `dorian-v1`, 13 skinned meshes, 209 finite bones, 84 per-mesh morph
channels and 23 decoded texture bindings. Successful loading produced no
console warnings/errors, page errors, failed requests or HTTP errors. Idle,
talk and the 0.25-second key-release pose were inspected. Delayed loading and
an intentional HTTP 503 both exercised the fallback with one request and no
retry loop. The deliberate failure case records its expected loader error.

The final local frontend group passed 53 tests; the asset-publisher suite
passed 52 tests. `npm --prefix frontend run typecheck` and the targeted
`VITE_DEPLOY_ENV=staging npm --prefix frontend run build -- --mode staging`
build passed. The default root build remains blocked by an existing missing
road-kit Git LFS asset; the staging build uses the prebuilt collider data.
Blender full-body
and portrait previews and the browser front, three-quarter, back, portrait,
talk and key-release captures provide visual evidence separately from these
code checks. Chromium used ANGLE SwiftShader in a container; this fixture is
not proof of a signed-in live encounter or physical-phone performance.

This is a provisional first character version. Owner appearance approval,
physical-phone performance, full-world lighting and future walking/seated
animation remain separate work. The model has no mobile LOD yet. Production
standing/talking/toss poses are the supported set; pronounced underarm folds
and a narrow rear collar seam remain visible at close range, and an extreme
raised-arm stress pose still pinches under the shirt arm. No claim is made that
every facial control, arbitrary outfit or future motion has been validated.

The local Rust command was attempted but could not run because this executor
has neither Cargo nor rustc. Remote native CI results must be reported
separately; frontend or browser passes do not substitute for a native test run.
