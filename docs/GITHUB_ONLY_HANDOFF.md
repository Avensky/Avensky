# GitHub-only continuation — private hairstyles

**Start here if you cannot download a ChatGPT attachment.** All source-safe instructions and code are in this repository. Read root AGENTS.md, docs/PERSONAL_HANDOFF.md, this file and the [hair recipes](../scripts/hair/README.md). Do not depend on sandbox links, the previous ChatGPT account, or a downloaded handoff ZIP.

## What was recovered

The transfer session recovered the original 12 fitted Espresso GLBs and checked the bytes of the 11 still-active original styles against the main catalog. Hair_07 is a legacy long-waves archive; the active slot is Flora_01. Three Curly styles and Space_Buns are registered. PR #136 merged the updated Space Buns hairline metadata; PR #153 merged dialogue, layered growth, poke reactions, tactical wheels and local minimap pings. PR #157 added the agent handoff. See `docs/hair-transfer-inventory.json` for the exact recovery targets and archived Hair_07 digest.

**Storage boundary:** the public repository contains only source, instructions and metadata. The transfer session had neither an authorized AWS identity nor network connectivity to S3. No new binary upload or cloud readback was performed. The recovered local GLBs, editable Blender review archive, FBX reference geometry and static Curly Mane review were in the previous session; do not assume those temporary files have been transferred. The current bucket should be checked first. Existing publisher receipts and catalog registration are not proof every current object exists.

## Recover the active set (no chat downloads)

On an authorized workstation, trusted staging host, or personal Work environment with AWS CLI and its existing read permission, use a current checkout of main. Keep the export folder outside the checkout. Do not ask for credentials in chat.

```sh
git fetch origin
git switch main
git pull --ff-only origin main
# Choose a private directory on the machine holding the authorized AWS identity.
python3 scripts/assets/recover_private_hair.py --repo . --exports /private/avensky/exports
python3 scripts/assets/recover_private_hair.py --repo . --exports /private/avensky/exports --fetch --receipt /private/avensky/hair-recovery.json
```

The first command checks local bytes without network access; missing objects are expected on a new checkout. The second fetches only the default 16 active hairstyle targets by immutable digest, checks actual length and SHA-256, and refuses to overwrite incorrect existing exports. Use repeatable `--only ID` for any other current catalog hairstyle (including the later named grooms). Use `--profile avensky-lightsail` only if that profile exists and has permission. Read-only recovery does not require the publisher's write role. Keep the receipt private and record only IDs/status in Git. Never publish a mismatch or a static prototype.

### Recovery with the existing publisher ticket

An agent with the GitHub connector can also recover the current models without
an AWS CLI identity. Follow the existing public-recipient/encrypted-ticket
procedure in `scripts/assets/README.md`. Keep the new private key outside Git,
merge only its public certificate, and download the matching run's encrypted
`wardrobe-ticket` artifact. The publisher includes the current catalog's
installed hairstyles as well as the newer preview collection. Use the ticket
within its fifteen-minute lifetime:

```sh
python3 scripts/assets/recover_private_hair.py --repo . \
  --exports /private/avensky/exports --only Space_Buns --fetch \
  --ticket /private/avensky/ticket.cms --key /private/avensky/recipient/private.pem \
  --receipt /private/avensky/space-buns-recovery.json
```

This route uses only the ticket's GET grant for the exact current catalog
digest. It does not upload, activate a revision, or use the PUT grants. The
same size, SHA-256, no-overwrite and private-receipt checks still apply. A
missing object, expired grant or wrong recipient is a recovery failure, not
permission to substitute a different model. The default local check never
requires a ticket. The AWS route above remains available.

For the retired Hair_07, use the separate legacy entry in the inventory to retrieve its old digest key through the authorized CLI, save in a private legacy folder, and verify the exact size/hash before opening it. If not found, locate the owner's original 12-style archive. Do not activate or replace Flora with Hair_07.

## Publish only missing approved fits

Use the current [private wardrobe publisher](../scripts/assets/README.md#publish-the-next-pack), not a Git commit of binary data. For example:

```sh
python3 scripts/assets/wardrobe_pack.py --source /private/avensky/exports --output /private/avensky/space-buns.zip --only Space_Buns
python3 scripts/assets/wardrobe_delivery.py publish /private/avensky/space-buns.zip --only Space_Buns
```

Both commands must use the same selected IDs. The existing OIDC publisher requests short-lived grants and checks the private digest and named copies. If local gh is unavailable, use the documented public-recipient/encrypted-ticket flow, with the private key and the actual binaries on the private export machine. Never commit or paste access keys, private keys, signed URLs or model files. Do not reupload identical already-verified assets merely to change accounts. A new revision uses the existing pending manifest flow; verify before promoting. If an object is missing and no original or fitted export can be accessed, report it as missing, not recovered. Do not generate a substitute or modify the catalog to hide the failure.

Commercial source archives and Blender working scenes belong in owner-authorized private authoring storage, separate from staging's game-readable catalog. If they are absent from that storage, the owner must supply the original purchased archives or authorize a private transfer from the machine holding the files. The current staging uploader is for approved game GLBs, not arbitrary source ZIPs. Do not broaden the IAM role or create public download links to work around this limitation.

## Finish fitting without rebuilding the foundation

Use the existing source-pinned curve recipes and real Vesper 88-joint bind, original Face4 skull and BaseColor, and stock braid/bonnet. Inventory the 15 new styles privately. Prove one short, one loose long and one tied style before batching compatible operations. Preserve vendor UVs, opacity, silhouette and authored cap; rigid alignment first, small localized corrections second. No universal shrinkwrap, fake scalp, blanket weight transfer or texture-based substitution of curl geometry. Prefer existing good donor styles for twin braids, flipped curls and space buns. Retain saved IDs for same-look replacements; use separate IDs for visibly different looks. Secondary motion is optional and family-specific (short and buns head-follow; long/tied free lengths only when validated); do not reuse Mia-specific deformation indiscriminately.

For each fit record source digest, rig, transform, actual material/color, phone/hero export hash/size, neutral and turn screenshots, headwear/collar clearance and physical-phone QA. Do not run a second full hair research program before checking existing exports. Earlier diagnostic methods are preserved on PR #67; use as a reference, not a wholesale merge. Keep PR #156 as the focused Flora tail-drape candidate until a real Blender export is reviewed. Wardrobe stack PRs #90/#92/#94/#97/#101 and #132 remain review work, not release-approved geometry.

## Resume prompt

Continue Avensky/Avensky on main. Read AGENTS.md, docs/PERSONAL_HANDOFF.md and docs/GITHUB_ONLY_HANDOFF.md. Use scripts/assets/recover_private_hair.py from an authorized private storage environment to restore existing fits before spending time on geometry. Verify which of the 16 current targets and later named styles already exist. Publish only missing verified approved GLBs with the existing private wardrobe publisher. Report any private source archive or export that cannot be accessed. Work on small, tested refinements from the strongest existing donor and preserve saved IDs. Keep paid model bytes out of public Git. Verify staging; do not promote to production.
