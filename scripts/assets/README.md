# Publishing private staging assets

Avensky keeps code, asset paths and SHA-256 release metadata in public GitHub. **Commercial GLBs, FBXs, source textures and raw license-controlled exports remain private**. Never commit vendor-owned bytes or put them into GitHub Actions artifacts.

The general uploader, `staging_upload.py`, accepts list-based URL/hash/size manifests and URL-to-hash/size mappings. It validates the export header, length and SHA-256, then publishes immutable digest objects used by the game. Collection publishers additionally create named browsing copies; use the appropriate publisher when both copies are required.

The general uploader looks for the manifest path relative to the source root, then the flat filename, `models/<filename>` and `objects/<sha256>`. If several copies exist, every copy must match the manifest before the uploader selects the first. A conflicting copy or a symlink outside the source root blocks that asset. Use a separate source directory for a different revision. Multiple verified URLs with identical content share one upload and one remote check per scan. This does not register extra game URLs.

**Staging deploys do not require an independent approval ceremony per asset.** A missing asset can fail that preview while the site and other updates still deploy. Keep restricted source files private and follow the original creator's terms for evaluation.

## Prepare interior archives locally

Use [`interior_intake.py`](interior_intake.py) to inventory an explicitly selected private interior batch, verify cached stages, and prepare supported embedded GLBs for review. The [interior intake guide](INTERIOR_INTAKE.md) covers source pairing, dependencies, resume behavior, and the distinction between preparation and game readiness. Keep its inputs, outputs and cache outside this public checkout.

## Choose the existing storage route

For the pending fourteen-object Loft Interior 13 release, use the
[focused Loft publication procedure](../../docs/assets/LOFT_PUBLICATION.md).
Its manual-only workflow is dormant until explicit destination approval; the
offline checks neither issue storage grants nor activate the pending manifest.

For the separate Corner Hotel candidate, use the
[inactive four-object publisher](../../docs/assets/CORNER_HOTEL_PUBLICATION.md).
It pins three derivative GLBs and their private collision JSON separately from
the original Loft release. Its manual destination-approved workflow does not
activate the pending candidate or place private geometry in this repository.

**GitHub Actions already has private storage access.** The existing `AvenskyStagingWardrobePublisher` role is selected through the staging environment variable `STAGING_ASSET_ROLE_ARN`. Use it for authorized, narrowly scoped storage jobs. SSH and AWS credentials in the fitting workspace are not prerequisites to a GitHub-side read or upload. A blocked direct S3 request describes that execution environment; it does not remove GitHub's or the operator server's storage authority.

| Available access | Where the transfer runs | Procedure |
| --- | --- | --- |
| GitHub Actions and the existing staging role; checking the Rook digest | The runner streams and hashes the exact private object, without a local reference export | [Verify Rook from GitHub](#verify-the-rook-object-from-github) |
| GitHub Actions, an approved upload manifest and a supported private source accessible to the runner | A scoped GitHub sender can publish and read back the approved export | Establish the private source transfer before claiming an upload. The Rook verifier below only reads existing storage. |
| Authorized operator session with the existing storage writer identity | On the connected host, after transferring the private exports there | [Server upload and verification](#publish-from-the-connected-staging-server); [Uri with both copies](#publish-uri-from-the-operator-host) |
| Existing GitHub publisher plus an export host that can reach private S3 | GitHub issues the ticket; the export host sends and reads back the bytes | [Publish the next pack](#publish-the-next-pack), or the Uri ticket procedure below |
| Marina boat pack on an export host that can reach private S3 | The staging role issues encrypted tickets and the export host sends the 24 models | [Publish the curated marina boats](#publish-the-curated-marina-boats) |
| Verified wardrobe digest objects already in storage | Inside S3 through the publisher workflow | [Organize verified wardrobe copies](#organize-a-verified-manual-upload-inside-lightsail) |

Storage authority and getting private export bytes to the sender are separate. A supported private download, transfer integration, or an already connected export host can supply the source. Merely having GitHub repository access does not transfer a local GLB to a runner. A workspace-only path or an upload ticket is not an external source URL. Never place the model, raw source data, credentials or signed source URLs in public Git, workflow inputs or logs. Committing the exact approved catalog and a focused sender is ordinary authorized implementation; missing source delivery is a transfer capability, not a request to set up storage again.

`--server-identity` selects credentials on the machine executing the uploader. It does **not** open SSH or use another machine's credentials. An authorized operator connection remains an alternative when exposed. The staging game gateway serves GET/HEAD only, and GitHub's deployment SSH key is restricted to site/game publication. Do not infer an operator shell from a successful deployment, invent a connection, or expand the game reader's permissions.

Keep existing user approval in effect and complete the available route without asking for the same upload permission again. Report an unavailable private source transfer or tool operation precisely after checking the supported routes. Respect actual network or approval denials; a new ticket does not override them.

## Publish the Landing Stage Pier collection

`frontend/scripts/staging-landing-stage-pier.json` is the reviewed URL/hash/size
manifest for private pier, dock and yacht-club modules. Its presence alone does
not activate it: keep the manifest outside `staging-private-asset-catalogs.json`
until every intended object has a complete readback receipt. Commercial GLBs and
textures remain on the export host and in the private bucket.

The focused `pier_delivery.py` wrapper reuses the existing staging-file validator,
marina certificate and exact-key session policy, and wardrobe encrypted-ticket
transport. It creates only immutable `staging/objects/<sha256>` runtime objects;
it does not claim to create a second named copy. Each batch contains at most
eight unique hashes so the existing role's restricted session policy fits the
STS limit. The game's registered logical URLs resolve to those digest objects.

When a new delivery recipient is needed, retain its private key outside Git and
write only its public certificate into the repository:

```sh
python3 scripts/assets/pier_delivery.py recipient /private/pier-receiver
```

After the complete reviewed manifest is ready, pin it and validate the local
exports. The request binds the canonical full catalog hash; adding a derivative
requires updating this request before authorization.

```sh
python3 scripts/assets/pier_delivery.py pin-request pier-release-001
python3 scripts/assets/pier_delivery.py validate-local /private/pier-kit/output
```

Merge the focused manifest, public certificate, request, publisher workflow and
helper changes. **Authorize private Landing Stage Pier upload** runs offline
checks on pull requests; matching main changes issue encrypted exact-key tickets
using the existing `STAGING_ASSET_ROLE_ARN`. It also supports manual dispatch on
main. A GitHub connector can trigger it through that normal reviewed merge; no
local `gh` login, new IAM permission or deployment SSH session is required.

Download `pier-ticket-BATCH-RUN-ATTEMPT` artifacts from the matching current-main
run. Extract each `BATCH.cms` and `BATCH.json` into one private directory. The
JSON binding contains only catalog hash, request ID, batch and source commit.
The sender checks all source files and tickets before any transfer, conditionally
uploads the pinned bytes, and fully reads back and hashes each object. Tickets
last fifteen minutes; artifact retention does not extend that window.

```sh
python3 scripts/assets/pier_delivery.py send /private/pier-kit/output /private/pier-tickets \
  --key /private/pier-receiver/private.pem \
  --source-commit FULL_AUTHORIZATION_RUN_HEAD_SHA \
  --receipt /private/pier-readback.json
```

A partial receipt preserves confirmed hashes while `complete` stays false. Retry
with fresh matching tickets and the retained recipient; immutable existing keys
are still fully verified. After complete readbacks, activate the manifest and
catalog in a separate focused change. Use World asset delivery for an independent
storage check and inspect authenticated in-game model requests separately from
traversal, docking and physical-device performance. Never place GLBs, private keys
or plaintext grant URLs in Git, Actions artifacts, workflow inputs or logs.

## Publish the curated marina boats

The [marina catalog](../../frontend/scripts/staging-marina-fleet.json) covers eight boats and three detail levels per boat. Run the sender on the host holding the original private export ZIP. It checks all 24 local GLBs, uses conditional writes to the approved digest keys, and verifies each full readback by size and SHA-256.

From an Avensky checkout on an export host with an authenticated GitHub CLI, run:

```sh
python3 scripts/assets/marina_delivery.py publish ~/Avensky-yacht-marina-trials.zip
```

The sender creates or reuses a local recipient key, requests three encrypted tickets using the existing staging publisher, and downloads and uses them on that host. Each ticket grants fifteen minutes of access to eight exact keys. Keep the recipient's private key on the export host.

For a host without an authenticated GitHub CLI, run the following once. Share the printed **public certificate** with the operator who can [run the marina upload workflow](https://github.com/Avensky/Avensky/actions/workflows/marina-upload.yml). The workflow accepts this base64 certificate and a request label. A focused change to the reviewed public PEM at `scripts/assets/marina-upload-recipient.pem` on main can also request tickets. Reuse the same private key for that recipient.

```sh
python3 scripts/assets/marina_delivery.py recipient
```

Download the three encrypted artifacts from the same run and attempt, and extract `helm.cms`, `dock.cms` and `distance.cms` into one directory on the export host. A rerun of the matching authorization run issues fresh tickets for the same valid recipient.

```sh
python3 scripts/assets/marina_delivery.py send ~/Avensky-yacht-marina-trials.zip /private/marina-tickets
```

For a recipient in a custom directory, pass `--recipient-directory /private/receiver` to the sender. After it reports 24 verified files, run [Verify private staging marina](https://github.com/Avensky/Avensky/actions/workflows/verify-marina-storage.yml) for an independent full readback before activating the Fleet catalog.

### Resume when an older sender reports `Unknown JSON field: "attempt"`

Use the run ID at the end of the authorization link printed by the sender. On the export host, the commands below wait for that run and send with its fresh tickets. If the original `publish` used `--recipient-directory`, pass the same directory to `send`.

```bash
(
  set -e
  repo=Avensky/Avensky
  read -rp 'Run ID from the sender: ' run
  [[ $run =~ ^[1-9][0-9]*$ ]]
  gh run watch "$run" --repo "$repo" --exit-status
  attempt=$(gh api "repos/$repo/actions/runs/$run" --hostname github.com --jq 'select(.status == "completed" and .conclusion == "success") | .run_attempt')
  [[ $attempt =~ ^[1-9][0-9]*$ ]]
  tickets=$(mktemp -d)
  trap 'rm -r "$tickets"' EXIT
  for lod in helm dock distance; do
    gh run download "$run" --repo "$repo" --name "marina-ticket-$lod-$run-$attempt" --dir "$tickets"
  done
  python3 ~/marina-upload/sender-tools/scripts/assets/marina_delivery.py send ~/Avensky-yacht-marina-trials.zip "$tickets"
)
```

After staging fetches the corrected publisher, update the extracted server copy for future `publish` calls.

```sh
sender="$HOME/marina-upload/sender-tools/scripts/assets/marina_delivery.py"
temp_sender=$(mktemp "${sender}.XXXXXX") &&
  git --git-dir=/var/lib/avensky-staging-deploy/source.git show FETCH_HEAD:scripts/assets/marina_delivery.py > "$temp_sender" &&
  mv "$temp_sender" "$sender"
```

## Verify the Rook object from GitHub

The **Verify private staging Rook** workflow, [verify-rook-storage.yml](../../.github/workflows/verify-rook-storage.yml), checks storage using the existing role. It needs neither SSH nor the private model in GitHub. Main-branch changes to the focused workflow, verifier, tests, request metadata or Rook catalog start the check automatically. It also supports **Run workflow** on main. To request a fresh current-main check through a GitHub connector that cannot dispatch workflows, change only `requestId` in [rook-storage-verification-request.json](rook-storage-verification-request.json) in a focused PR. This metadata cannot select a source, bucket, key or different character. Rerunning an old run still checks its old checkout; confirm the run's source commit.

The configuration job reads `STAGING_ASSET_ROLE_ARN` in the `staging` environment. The reader job has no environment, preserving the existing main-branch OIDC subject. It adds an inline session policy containing only `s3:GetObject` for the exact `caring-vegan/staging/objects/<sha256>` key derived from [staging-rook-character.json](../../frontend/scripts/staging-rook-character.json). It accepts only `/models/characters/male/rook/rook-dorian.v1.glb`, an exact lowercase SHA-256 and bounded integer byte count. It does not list the bucket, write objects or change IAM. A session policy restricts the existing role's permissions; it does not grant new access. [AWS session policy rules](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRoleWithWebIdentity.html)

The verifier performs a full `GetObject` without a byte range. It requires HTTP 200 and the exact content length, hashes bounded stream chunks through EOF, then checks the GLB v2 header, declared length, observed length and SHA-256. SDK connect/read timeouts, limited retries and the five-minute job timeout bound the check. Private bytes remain in the runner's streaming buffers; the artifact contains only `rook-storage-verification.json`, never the GLB or temporary directories.

The artifact name includes the run ID and attempt. Its small receipt records the source commit, request ID, exact key, expected and observed bytes/hash, timestamp, `found`, `verified` and a fixed error code where needed:

| Receipt | Meaning |
| --- | --- |
| `status: verified`, `found: true`, `verified: true` | The complete object matches the committed Rook release. This is storage readback evidence. |
| `status: missing`, `found: false`, `verified: false` | S3 explicitly reported `NoSuchKey`/404. The workflow fails; source delivery is still needed. |
| `status: error`, `found: true`, `verified: false` | S3 returned an object, but its response, stream, GLB header, size or hash failed verification. |
| `status: error`, `found: null`, `verified: false` | The check could not establish availability, for example because access or setup failed. |

An access-denied 403 is **not proof of absence**: S3 can return it for a missing key when the reader lacks `ListBucket`. Keep that result as an error rather than broadening this verification session. [AWS GetObject behavior](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html) A safe `verification_not_completed` receipt is initialized before SDK installation and AWS authentication so those later failures cannot look verified. Failures before receipt preparation remain visible workflow/setup failures.

Only a full matching read returns success; missing and all errors return nonzero. Artifact preservation runs on failure without swallowing the failed check. This workflow does not upload new bytes, activate Rook or modify the asset catalog registry. Follow [Rook's delivery and promotion](../../docs/assets/ROOK_DORIAN_CHARACTER.md#private-upload-and-promotion) after actual verification, then check the signed-in game request and appearance separately.

## Publish from the connected staging server

Run these commands **inside the established operator session**, from a checkout containing the approved catalog and asset scripts. Use the configured SSH alias or supported server connection recorded in private infrastructure notes. Transfer exports through that authorized connection into a private operator-owned directory outside the public checkout and served site. Keep credentials out of Git, CI logs and chat.

The host needs Python 3.11+, AWS CLI and its existing storage writer identity. The target is the private `caring-vegan` bucket in `us-west-2`. The configured publisher can create and read approved keys under `staging/objects/`; the game reader remains separate. If needed, `aws sts get-caller-identity` identifies the active principal locally. Use the same profile as for the upload and keep identity details private.

First validate the exports against their approved manifest:

```sh
python3 scripts/assets/staging_upload.py \
  --source /private/exports \
  --manifest /private/catalog.json \
  --server-identity
```

Then conditionally upload and verify the remote objects:

```sh
python3 scripts/assets/staging_upload.py \
  --source /private/exports \
  --manifest /private/catalog.json \
  --server-identity --upload --verify-remote
```

To read and verify existing storage without writing, keep the same local reference exports and omit `--upload`:

```sh
python3 scripts/assets/staging_upload.py \
  --source /private/exports \
  --manifest /private/catalog.json \
  --server-identity --verify-remote
```

For a configured named profile, replace `--server-identity` with `--profile avensky-lightsail`. Repeat `--manifest` for multiple collections. From an extracted pack containing the uploader and catalog, use `python3 staging_upload.py --source . --manifest catalog.json` with the same flags.

This uploader creates **only `staging/objects/<full-sha256>`**. It sends `If-None-Match: *`, a SHA-256 checksum and the required `bucket-owner-full-control` ACL. `--verify-remote` checks exact byte count and full-object SHA-256 metadata; absent or composite checksum metadata causes a complete GET and local hash check. An existing object still needs verification. A dry run, ETag or successful PUT alone is insufficient.

For readable folders, use the collection's issue/send publisher on the connected host, or organize already verified wardrobe digests using the existing copy workflow. Do not claim the general uploader created a second copy.

### Publish the American Cities buildings and props

The Three Cities native map uses 37 building designs and nine Industrial prop designs from the private Avensky American Cities kit. The registered [city catalog](../../frontend/scripts/staging-tricity-models.json) identifies each original GLB by its logical URL, SHA-256 and byte length. The 46 files total 106,672,072 bytes and contain their own textures.

On a host with the extracted kit, run the first command from the repository root to verify the exports. On the connected publisher host, run the second to make those exact models available through the staging release. Set `city_exports` to the extracted kit's `assets` directory.

```sh
city_exports=/private/Avensky-Three-Cities/assets
city_catalog=frontend/scripts/staging-tricity-models.json
python3 scripts/assets/staging_upload.py --source "$city_exports" --manifest "$city_catalog"
python3 scripts/assets/staging_upload.py --source "$city_exports" --manifest "$city_catalog" --server-identity --upload --verify-remote
```

A successful publication reports `remote SHA-256 and size verified` for all 46 files. The city catalog can deploy before these bytes reach storage. To verify delivery to the game as well, open the deployed map while signed in and check a model request under `/__staging-assets/<release>/models/buildings/tricities/` against its catalog entry.

### Publish Uri from the operator host

Uri's publisher handles both the runtime digest and the named `characters/uri/` revision. Use a checkout of the approved main catalog, `frontend/scripts/staging-uri-character.json`, and place the matching export at `/private/exports/uri-dorian.v1.glb`. This route uses the host's existing writer identity through boto3's normal credential chain. If a named profile is already configured, select it with `AWS_PROFILE=avensky-lightsail` on the `issue` command. The host needs Python 3.11+, OpenSSL 3, boto3 and storage connectivity.

Choose an unused private delivery directory, or reuse a retained recipient whose matching private key is available and whose certificate has at least fifteen minutes of validity remaining. The following example creates a recipient; replace `UNIQUE` with this delivery's private directory name:

```sh
umask 077
python3 scripts/assets/wardrobe_delivery.py recipient /private/uri-delivery-UNIQUE
python3 scripts/assets/uri_character_delivery.py issue \
  /private/uri-delivery-UNIQUE/recipient.pem \
  /private/uri-delivery-UNIQUE/ticket.cms
python3 scripts/assets/uri_character_delivery.py send \
  /private/exports/uri-dorian.v1.glb \
  /private/uri-delivery-UNIQUE/private.pem \
  /private/uri-delivery-UNIQUE/ticket.cms
```

When reusing a retained recipient, skip the `recipient` command and point `issue` and `send` at that recipient's private directory. Run `send` within fifteen minutes of `issue`. All model bytes and both readbacks stay on the operator host and in private storage. `issue` signs grants using that host's identity; it does not prove storage will accept them. `send` validates the exact catalog bytes, conditionally uploads both keys, and performs complete GET/size/SHA-256 checks for both destinations, including existing objects. Keep the private key and encrypted ticket private; do not print signed URLs.

For the current Uri v1 catalog, the expected receipt fields are:

| Field | Value |
| --- | --- |
| Catalog | `frontend/scripts/staging-uri-character.json` |
| Logical URL | `/models/characters/npcs/uri/uri-dorian.v1.glb` |
| Size | `18359120` bytes |
| SHA-256 | `858ee7d4c1758ca2597a47ed4383afd8e1234d6fc09604fa47e77715d21cd3d6` |
| Runtime key | `staging/objects/858ee7d4c1758ca2597a47ed4383afd8e1234d6fc09604fa47e77715d21cd3d6` |
| Named copy | `staging/objects/characters/uri/uri-dorian--858ee7d4c175.glb` |

These are expected coordinates, not an upload receipt. Derive later revisions from the approved catalog and publisher. Record success only after the sender prints:

```text
Verified uri-dorian.v1.glb at both private staging destinations
```

**Using GitHub-issued authorization instead:** the existing **Authorize private staging Uri character** workflow (`uri-character-upload.yml`) runs on main using `STAGING_ASSET_ROLE_ARN`. It uses the public `scripts/assets/uri-character-recipient.pem` and emits `uri-character-ticket`, containing `ticket.cms`. Download the matching artifact and use the same `send` command on the export host with the retained matching private key. For an unchanged catalog, rerun its matching authorization run when the ticket expires. After a catalog change, use the new automatic run or dispatch a fresh run on current main; an older run signs its older checkout. Verify the run's head SHA and catalog before downloading its ticket. Reuse a valid recipient; a certificate-only PR is unnecessary for an ordinary retry. If a new recipient is needed, commit only its public certificate in the focused catalog PR. One-day artifact retention does not extend the fifteen-minute ticket lifetime. GitHub issues grants; it does not receive or upload the private GLB.

### Verify publication and game delivery separately

Record the catalog/source commit, logical path, exact object keys, byte count and verified SHA-256 results. A sender that creates two copies must verify both. Keep receipts free of credentials and signed URLs. A successful authorization workflow confirms a ticket; a site deployment confirms source/catalog publication. Neither establishes a completed model upload.

Add the matching row to the registered catalog and merge the focused PR. For Rook replacements and candidates using a pending catalog, first obtain a successful full readback of every required destination; keep their entries outside the active catalog until then. Other staging candidates can install release coordinates before the upload succeeds; record pending delivery accurately. After both bytes and website are published, open the style or character while signed in. Inspect its same-origin request in the Network panel. Check the release ID, HTTP 200 and byte length. To confirm the served hash, use that request's URL in the following snippet. Keep session cookies on the host.

```js
const url = new URL(prompt("Paste the staging model URL"), location.origin);
if (url.origin !== location.origin) throw Error("Use the same staging origin");
const res = await fetch(url);
if (!res.ok) throw Error(String(res.status));
const bytes = await res.arrayBuffer();
const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
console.log(bytes.byteLength, Array.from(hash, n => n.toString(16).padStart(2, "0")).join(""));
```

| Observation | Next step |
| --- | --- |
| The fitting workspace lacks an AWS profile or direct S3 access | Use the existing GitHub role for supported scoped storage jobs. For Rook, run the readback workflow above. An available operator connection is another route. |
| GitHub has storage access, but the private export is only in the fitting workspace | Identify a supported private transfer to the sender. A runner cannot read another workspace's local path; this does not require SSH or new storage credentials. |
| The agent session does not expose an operator connection or a runner-readable private source | Report the missing transfer capability after checking the available integrations. Keep GitHub's storage authority and source delivery distinct. |
| The ticket workflow succeeded, but no sender receipt exists | Run the collection sender and verify its required destinations; workflow success alone is authorization. |
| The ticket expired, but its recipient/key still match | Refresh authorization for the matching catalog and retry with the retained key. A changed catalog needs a fresh current-main run or operator-host issue; do not rerun an obsolete catalog or rotate a valid recipient unnecessarily. |
| The server can stream a model, but upload returns AccessDenied | Check the [publisher identity and upload policy](#upload-returns-accessdenied). Keep the game gateway read-only. |
| The browser returns 401 | Sign in normally, then repeat the same-origin model request. |
| A new model is missing after deploy | Compare the deployed logical path, digest and size with storage and the staging request. Check deployment and object publication separately. |

**Deployment connection:** `RELEASE_SSH_KEY` and `RELEASE_HOST`, `RELEASE_KNOWN_HOSTS`, `RELEASE_USER` configure the restricted receiver. It accepts only `publish-frontend` and `publish-staging-with-game` for a commit. This key is not an operator-shell or SCP/SFTP credential. Use the existing GitHub publisher or an independently available operator connection for storage work.

**Optional phone fallback:** an operator already signed into Lightsail can extract a private package and upload the missing digest files inside `objects` to the bucket's `staging/objects/` prefix. Check existing keys and preserve private permissions. Then use [GitHub's Rook verifier](#verify-the-rook-object-from-github) for that exact asset, or the applicable server verification above; console success alone is not a checksum receipt. **Preview from Files** is a local device preview and does not publish the model for other players.

## Upload returns AccessDenied

Check the action and identity in the AWS error. For a server upload, run `aws sts get-caller-identity` in the same shell as the uploader. For a named profile, add the same `--profile` to the identity check. For a phone upload, check the role in the console account menu. The game uses a read-only identity to serve assets.

If `s3:PutObject` was denied, an IAM administrator can add this identity policy to the operator user or role used for publishing. In IAM, select that user or role, open **Permissions → Add permissions → Create inline policy → JSON**, paste the policy, and name it `AvenskyStagingAssetPublisher`. For an IAM Identity Center sign-in, update the permission set assigned to the operator account. Keep the game reader’s existing policy.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublishAndVerifyStagingObjects",
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "s3:GetObject"
      ],
      "Resource": "arn:aws:s3:::caring-vegan/staging/objects/*"
    },
    {
      "Sid": "SetStagingBucketOwnerControl",
      "Effect": "Allow",
      "Action": "s3:PutObjectAcl",
      "Resource": "arn:aws:s3:::caring-vegan/staging/objects/*",
      "Condition": {
        "StringEquals": {
          "s3:x-amz-acl": "bucket-owner-full-control"
        }
      }
    }
  ]
}
```

The ACL statement permits only the bucket-owner-full-control setting for this prefix. The publisher can upload and verify a known release key under `staging/objects/`. The uploader uses a conditional write to preserve existing objects. A console session also needs permission to open the Lightsail bucket and list the folder. If the error occurs while opening the Objects tab, check the action named in that error. [AWS Lightsail console permissions](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-bucket-management-policies.html)

On a phone, open **Lightsail → Storage → caring-vegan → Objects → staging → objects** with the operator sign-in. Extract the wardrobe pack and upload the missing files from inside its `objects` folder using **Upload → File**. On the operator host, run the pack’s `--verify-remote` command to confirm all twenty digests. [AWS Lightsail upload instructions](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-uploading-files-to-a-bucket.html)

## One-time dry run and upload

In PowerShell, from your local Avensky repository:

~~~powershell
py -3 .\scripts\assets\staging_upload.py --source "$HOME\Downloads\AvenskyHairStaging" --manifest .\packages\wardrobe-catalog\fitted-hair.json --profile avensky-lightsail
~~~

The above command validates but **does not upload**. Add --upload to publish. For multiple collections repeat --manifest.

The private source directory may contain the files in its root, a flat models folder (the original hair ZIP), or matching logical models/characters/... paths. Keep it outside the public git checkout.

## Automatic export watcher

Choose a permanent private export folder, such as C:\AvenskyPrivate\exports. Run this once to install a **per-user Task Scheduler job at login** using your existing AWS CLI profile:

~~~powershell
.\scripts\assets\watch-staging-uploads.ps1 -Source "C:\AvenskyPrivate\exports" -Manifest @(".\packages\wardrobe-catalog\fitted-hair.json", ".\frontend\scripts\staging-fitted-assets.json") -InstallAtLogon
~~~

Omit -InstallAtLogon to keep it running in the current terminal instead. The watcher checks every 10 seconds and publishes matching, fully exported assets only. Unapproved, unlisted or half-written models are never uploaded. Use a permanent private source directory so the scheduled task continues to find exports after a restart. The task stores **no AWS keys**.

To stop it:

~~~powershell
Stop-ScheduledTask -TaskName "Avensky Private Staging Asset Watcher"
~~~

To remove it:

~~~powershell
Unregister-ScheduledTask -TaskName "Avensky Private Staging Asset Watcher" -Confirm:$false
~~~

## No repeated asset release steps for internal staging

Assets are experiments. A model may fail to load, clip, look unrealistic, or perform badly; this does **not** prevent an unrelated UI/game update from deploying. New assets follow the existing automatic uploader and checked-in catalog. On the fast staging server, **each main merge deploys the website and the matching game server**, with the gateway reading candidate asset paths from the installed catalog and streaming from private S3 on demand. No `STAGING_FITTED_HAIR` variable and no per-model verified release installation.

A one-time privileged staging-host update is documented in [Rapid staging deploy](../../docs/STAGING_AUTODEPLOY.md). It replaces the old receiver/gateway once; after that, new main merges do not need operator intervention. The protected staging domain and private S3 remain protected. **Production remains manual and requires a separate asset/license review.**

A working Windows watcher has **not** been confirmed yet: its last reported Task Scheduler result was `2`. The original 12 hairstyles were uploaded successfully by the earlier manual uploader. Fix the watcher once rather than repeating uploads on every new pack.

See [asset clearance](../../docs/ASSET_CLEARANCE.md): imported models are evaluation candidates, not guaranteed functional or commercially licensed. Individual/indie license terms depend on the creator and applicable business-size thresholds.

## Tests

~~~powershell
py -3 -m unittest discover -s scripts/assets -p "test_*.py" -v
~~~

## Wardrobe pack for phone and staging

The deployment hostname is **staging.avensky.com**. Each main merge publishes the site and catalog. The pack contains fifteen fitted hair models, including Flora and Jasmine, and five original Pack 7 tops. All fifteen hairstyle paths come from the shared fitted-hair catalog. The five top rows are pinned to the same SHA-256 and length as the existing staging garment entries.

1. Place the verified phone GLBs and the original five tops in a private directory. The pack builder accepts logical model paths, matching catalog basenames, or `objects/<sha256>`. Build the ZIP with the command below. It rejects missing or mismatched exports. Keep the package outside the public checkout.
2. For **all testers**, extract it on the staging operator host and use its existing writer identity. Run the uploader with `--upload --verify-remote`. Existing keys are left intact. The tool confirms the remote size and SHA-256, including a readback when an old key lacks a full-object checksum. Alternatively, from a signed-in Lightsail console on a phone, add the twenty files **inside** `objects` directly under the private bucket’s `staging/objects/` prefix. The filenames are the digests and have no extension. Do not upload the ZIP or introduce a second `objects` folder.
3. For **this device**, select the ZIP in **Load wardrobe pack**. This control appears on a pending hairstyle and in **Wardrobe → Middle → Tops**. The browser validates each object against its own release catalog and reuses it after reload. This path also works when a shared object is missing.
4. Verify shared availability from a signed-in browser with an empty device cache. Select each cut and equip each top. Inspect the authenticated same-origin model request and compare its size and digest as described above. Record the site commit, release ID, remote receipts and any missing objects separately. A locally loaded model cannot establish availability for other accounts.

```sh
python3 scripts/assets/wardrobe_pack.py --source /private/avensky/exports --output /private/Avensky-Staging-Wardrobe-Pack.zip
# From the extracted ZIP on the operator host
python3 staging_upload.py --source . --manifest catalog.json --server-identity --upload --verify-remote
# Read-only receipt check
python3 staging_upload.py --source . --manifest catalog.json --server-identity --verify-remote
```

## Direct uploads and readable wardrobe folders

The private bucket has two views of each released model. The game reads `staging/objects/<full-sha256>`. Operators browse the actual GLBs under `staging/objects/hairstyles/` and `staging/objects/tops/`. The label comes first in each filename. The twelve-character suffix identifies its fit revision. Keep existing game keys in place. A new fit gets a new key in each view. The named copies use additional private bucket storage.

### Enable the publisher once

The established publisher role is `AvenskyStagingWardrobePublisher`, selected through `STAGING_ASSET_ROLE_ARN`. Reuse that configuration for routine releases. The following steps are for initial setup or configuration recovery, not a prerequisite to every upload.

1. In the AWS account that owns `caring-vegan`, an IAM administrator runs [enable-wardrobe-role.sh](enable-wardrobe-role.sh) in AWS CloudShell. This sets up a dedicated role for Avensky’s main branch to read and write only `staging/objects/*`. It reuses an existing GitHub OIDC provider or creates one. For a previously created publisher role with this trust and grant, use its ARN directly. The game reader and deployment SSH key serve separate purposes.
2. In the **Avensky/Avensky** repository, open **Settings → Environments → staging → Environment variables**. Set `STAGING_ASSET_ROLE_ARN` to the role ARN. A repository Actions variable of the same name also works. The first job reads the configuration inside staging. The signing job uses the trusted main-branch OIDC subject. For accounts with customized GitHub OIDC subjects, set the trust to the actual main-branch subject. The setup script uses this repository’s immutable owner and repository IDs.
3. Run the private publisher below to confirm access. A successful ticket job authorizes delivery. The local publisher prints a confirmation for each model only after reading both objects back and hashing the actual bytes.

### Publish the next pack

On an authorized export host with storage connectivity, use Python 3.11+, OpenSSL 3 and a GitHub CLI session with permission to dispatch workflows and download artifacts. This can be the connected operator server. Use the [server route](#publish-from-the-connected-staging-server) when the fitting workspace cannot reach storage. From a checkout of the approved main catalog, run:

```sh
python3 scripts/assets/wardrobe_delivery.py publish /private/Avensky-Staging-Wardrobe-Pack.zip
```

The command checks the whole pack, requests a short-lived grant from GitHub Actions, and streams the GLBs **directly to the private bucket**. It accepts both the game ZIP and the named-folder ZIP. Existing correct objects pass readback and mismatches fail. Rerun after an interruption. For automatic delivery during fitting, add `--publish` to the existing `wardrobe_pack.py --source DIR --output PACK.zip` build command. For a single new or revised item, add `--only ID` to the build command, using its approved catalog ID (for example, `--only Iris_01`). Repeat the option for a small batch. Only those source GLBs are needed. Use the same selection when retrying `publish` or `send` on that ZIP. No workstation is needed when a cloud fitting agent holds the exports and can reach the storage endpoint. The GitHub runner receives a public certificate and returns an encrypted ticket; model bytes stay on the private export machine and in the bucket.

An explicit `--only` can select any current fitted-hair catalog ID, including
`Space_Buns` and the older installed styles. Eligibility does not depend on
the UI's `previewFromFile` flag. Omitting `--only` retains the existing newer
hairstyle collection plus five tops, so existing full-pack deliveries do not
suddenly require the older assets. Pending replacements may target any
current wardrobe URL and still require verification before catalog promotion.

To stage replacements while testers continue using the current fits, put the proposed URL-to-{SHA-256, size} mappings in `packages/wardrobe-catalog/pending-wardrobe.json` using the same `sha256` and `size` fields as the runtime manifest. Only existing wardrobe URLs are accepted. Merge the reviewed pending manifest with a valid public delivery certificate already on main. A pending-manifest change triggers a fresh authorization run from that merge, so retain a valid recipient and its private key. Add `--pending` to the pack builder and to `publish` or `send`. After both object readbacks succeed, promote those exact hashes and sizes in the runtime catalog, refresh their preview cards, and remove the promoted entries. Remove the pending file when it is empty; this also issues an unused ticket for the now-current catalog.

For an agent with a GitHub connector and no authenticated local `gh` session:

1. Reuse the reviewed public recipient when its retained private key is available and the certificate has at least fifteen minutes of validity remaining. If a new recipient is needed, run `python3 scripts/assets/wardrobe_delivery.py recipient /private/this-release` in a new private directory. Copy **only** its `recipient.pem` to `scripts/assets/upload-recipient.pem` in the focused catalog PR. Keep `private.pem` with the private pack. Merging a change to the public certificate or pending manifest into main triggers **Authorize private wardrobe upload**. A runtime-catalog-only merge with a reused recipient does not trigger this wardrobe workflow: dispatch a fresh authorization run on current main, or use `wardrobe_delivery.py issue` on the authorized operator host with the matching checkout. For an unchanged catalog, rerun its matching authorization run when the ticket expires. An older run signs its older checkout, so do not reuse it after a catalog or pending-revision change.
2. Check the run's head SHA and catalog, then download its matching `wardrobe-ticket` artifact and extract `ticket.cms`. Run `python3 scripts/assets/wardrobe_delivery.py send /private/pack.zip /private/this-release/private.pem /private/ticket.cms`. Use the same `--pending` and `--only` selection when applicable. Record the verified filenames and any failures. A lost private key requires a fresh recipient. Upload links expire after fifteen minutes.

For recovery, pass that same private ticket and key to
`recover_private_hair.py --fetch --ticket /private/ticket.cms --key
/private/this-release/private.pem --exports /private/exports --only Space_Buns`.
This uses only the exact catalog digest's GET grant and verifies the downloaded
bytes before installing them. It never sends an upload. See the
[GitHub-only recovery handoff](../../docs/GITHUB_ONLY_HANDOFF.md#recovery-with-the-existing-publisher-ticket).

For a manual Lightsail upload, build a second ZIP with `wardrobe_pack.py --source DIR --output Folders.zip --folders-only`. Extract it, open **Lightsail → Storage → caring-vegan → Objects → staging → objects**, then upload the two directories. This adds the named copies for a batch whose game keys are already present. The original game ZIP continues to work with **Load wardrobe pack**.

### Organize a verified manual upload inside Lightsail

For a wardrobe batch already uploaded under its full digest keys, the **Organize verified staging wardrobe** workflow copies the model data inside S3. It cannot ingest a new local export or create a missing source object. Its allowlist comes from the wardrobe catalogs and does not include Uri's character catalog; use the Uri publisher for that character. Its input is `scripts/assets/verified-wardrobe-sources.json`. Each entry maps a catalog SHA-256 to the quoted ETag from the same successful full-object GET used to verify its size and SHA-256. An ETag alone cannot establish that the model matches the catalog.

Merge the receipts into main to start the copy, or rerun the workflow for the current receipts. It uses the staging publisher role, pins the source ETag for each copy, creates the named key conditionally, and requires the destination's full SHA-256 and size to match. A changed source or mismatched destination fails verification. A direct export still uses the private pack publisher above. Both PUT and COPY send the Lightsail ownership setting `bucket-owner-full-control`. The direct upload includes it in the signed headers. See the [Lightsail upload instructions](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-uploading-files-to-a-bucket.html) and [Lightsail copy instructions](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-copying-moving-bucket-objects.html).

### Organize the Rook manual folder upload

The owner-confirmed Rook upload is inside the extracted archive folder:
`staging/objects/Avensky_Rook_Storage_Upload_v1/objects/7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed`.
It already contains the source bytes, so another device upload is unnecessary.
Use [Organize private staging Rook](../../.github/workflows/organize-rook-storage.yml),
whose committed [plan](rook-storage-organization-plan.json) identifies only this
approved release and source. A main-branch change to the focused organizer,
tests, plan or workflow starts it; **Run workflow** on main safely retries it.

The organizer fully reads the source, verifies the catalog's length, GLB v2
header and SHA-256, and takes its ETag from that same response. It then creates
these private copies inside S3:

| Purpose | Key in `caring-vegan` |
| --- | --- |
| Game runtime | `staging/objects/7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed` |
| Readable character folder | `staging/objects/characters/rook/rook-dorian--7d861d0898b6.glb` |

Each copy pins the verified source ETag, requires destination nonexistence,
and sets `bucket-owner-full-control`. Existing destinations must pass a full
GET and hash; a mismatch fails without overwriting them. The original nested
upload remains in place. The scoped session can read only these three keys and
write only the two destinations; it cannot list, delete or change IAM.

After organization succeeds, the workflow assumes a second, read-only session
and runs the existing `verify_rook_storage.py` against the canonical digest at
the same main commit. The artifact contains only the two nonsecret receipts,
never model bytes. Only a complete matching canonical readback permits the
separate catalog activation. Confirm staging publication and the signed-in
model request afterward. This Rook-specific operation does not use or extend
the wardrobe allowlist and does not activate archived coats.

### Original character eye textures

`packages/wardrobe-catalog/eye-textures.json` records the 18 original Dorian eye
WebPs, their original source filenames, dimensions, SHA-256 digests and byte
lengths. Commercial image bytes stay outside GitHub. The default hair/top pack
and its ticket are unchanged: eye IDs must be selected explicitly.

Use the same wardrobe pack and sender as the female wardrobe. For example:

```bash
python3 scripts/assets/wardrobe_pack.py --source /private/eye-exports --output /private/eyes.zip --only dorian-eye-02 --only dorian-eye-16
python3 scripts/assets/wardrobe_delivery.py send /private/eyes.zip /private/recipient/private.pem /private/ticket.cms --only dorian-eye-02 --only dorian-eye-16
```

The source directory contains the catalog URL basenames, or `objects/<sha256>`.
The **Authorize private character eye textures** workflow reuses the established
staging role and wardrobe issuer, selects only the reviewed eye IDs, and emits
an encrypted `eye-texture-ticket`. Keep the matching private key on the export
host. A reviewed eye catalog or public recipient update on main issues a fresh
ticket; after any catalog change, use a current-main run. The public certificate
is `scripts/assets/eye-texture-recipient.pem`; never commit its private key.

The sender validates RIFF/WebP framing and the approved bytes, then conditionally
creates and fully hashes both `staging/objects/<sha256>` and
`staging/objects/eyes/<label>--<digest-prefix>.webp`. The authenticated asset gateway
already serves WebP through the existing versioned `/textures/` route. Add the
eye catalog to `frontend/scripts/staging-private-asset-catalogs.json` only after
every intended texture has both readback receipts. Ticket issuance is not a
completed upload, and texture readback is separate from iris alignment checks
on each supported character rig.

### Rook original outfits and fitted leather jacket

Use the same `wardrobe_pack.py` and `wardrobe_delivery.py` transport as the
female wardrobe. `packages/wardrobe-catalog/rook-original-outfits.json` pins the
seven original assemblies and the fitted leather jacket. The separate
`rook-original-outfit-lods.json` pins the jacket's smaller mobile texture export;
it is not an additional player-facing outfit. The default hair/top pack remains
unchanged. Select these assets explicitly, for example:

```bash
python3 scripts/assets/wardrobe_pack.py --source /private/rook-outfits --output /private/rook-jacket.zip --only rook-leather-jacket --only rook-leather-jacket-mobile
python3 scripts/assets/wardrobe_delivery.py send /private/rook-jacket.zip /private/rook-delivery/private.pem /private/rook-delivery/ticket.cms --only rook-leather-jacket --only rook-leather-jacket-mobile
```

The source directory contains the catalog URL basenames, or `objects/<sha256>`.
Select any original assembly with `--only dorian-original-01` through
`--only dorian-original-07`; repeat the option to publish several. Build the pack
against the exact catalog revision being authorized. The source-safe export and
fitting recipes live in `scripts/characters/rook/`; keep their commercial inputs,
generated GLBs and private build reports outside Git.

**Authorize private Rook original outfits** reuses the established
`STAGING_ASSET_ROLE_ARN` publisher and selects the exact IDs from both catalogs.
A main-branch change to either catalog, its workflow, or the public
`scripts/assets/rook-outfit-recipient.pem` issues an encrypted
`rook-outfit-ticket`. Reuse the retained matching private key while the public
certificate is valid. Use a fresh authorization for the current catalog; the
ticket expires after fifteen minutes. Its artifact retention does not extend
that window. Do not ask the owner for SSH, another upload approval or credentials
when this established route is available.

The sender conditionally creates the immutable `staging/objects/<sha256>` key
and the named `staging/objects/outfits/rook-originals/<label>--<digest-prefix>.glb`
copy. Mobile copies use the `outfits/rook-originals/mobile/` subfolder. It fully
GETs and hashes both destinations, including already existing objects, and
requires the approved byte length and SHA-256. Record those results before
registering both catalogs in `frontend/scripts/staging-private-asset-catalogs.json`.
An issued ticket, successful PUT, catalog merge or staging deployment alone is
not a completed readback. Runtime fit and physical-device performance remain
separate from delivery verification.

### Garage departure sound

Run the local import recipe with FFmpeg and Python 3 from the repository root.

```sh
scripts/assets/prepare-garage-departure-audio.sh /path/to/sonniss/wavs frontend/local-garage-audio
npm --prefix frontend run dev
```

The recipe reads the uploaded Sonniss filenames. The two unnamed downloads are
the 2017 Part 8 asphalt boot footsteps (`download`) and Soundholder's 2019
Part 6 Harbours of Norway pier recording (`download(1)`). The other three
recordings are the Audi A4 door, Renault Master belt and Mazda MX-5 NBFL engine.
The outputs are local development files. Keep source WAVs and these development
copies out of Git. Review the [Sonniss license](https://sonniss.com/gdc-bundle-license)
before distributing the game audio.

Staging uses the authenticated asset gateway. Its catalog lists seven MP3
payloads as binary routes so the installed gateway can serve them without
a host update. Web Audio decodes the bytes. Production can opt in via
`VITE_GARAGE_DEPARTURE_AUDIO_BASE` and serves no departure audio by default.
The frontend build excludes the local exports.

To publish a reviewed revision, update the staging catalog with each generated
clip's SHA-256 and byte length. Generate a fresh public recipient certificate
with its key retained locally and commit the certificate to
`scripts/assets/garage-audio-recipient.pem`. The merge runs **Authorize private
staging garage audio**. Download its encrypted `garage-audio-ticket` artifact
and use it within fifteen minutes.

```sh
python3 scripts/assets/garage_audio_delivery.py send frontend/local-garage-audio /private/key.pem /private/ticket.cms
```

The publisher checks the uploaded bytes at both the digest key and the
`audio/garage-departure/` browse key. Keep the recordings and private key outside Git.

Use Enter World from the Garage. Listen for alternating planted steps, the door
release, then the belt after the door closes.
The Miata 1.6 recording is a temporary stand-in for the starter coupes (AE86,
BRZ, FR-S and GT86), not an authentic recording of those models. Other road
families use their normal procedural engine. The accelerating take plays once
as the car moves; it is never used as a permanent engine loop. The steady idle
source remains alive on the apron and transfers into the live car's existing
spatial/echo mixer after the world paints. The live car then applies a bounded
RPM/load envelope to that same source. It replaces only the local synthetic
engine; tire, turbo, boost and other vehicles keep their existing sound routes.
Boarding and world driving share one AudioContext and one decode per clip and
asset release. Missing optional recordings leave the live procedural fallback
available. Harbor ambience comes in as the shutter opens and fades after the
world handoff. Check engine/master mute, hidden tabs, back or failed admission,
stale/disconnected sessions and a second attempt. Exact source identity is
covered in `frontend/tests/garage-audio-continuity.test.mjs`; listening with the
installed private recordings is still needed to tune the mix.

## Shopping mall delivery and activation

The pending [shopping mall manifest](../../frontend/scripts/staging-shopping-mall.json)
contains the exact private visual chunks, shared textures and collision object.
The [focused workflow](../../.github/workflows/shopping-mall-delivery.yml) reads
that standalone manifest directly. It does not need the manifest in the active
staging registry to issue tickets.

Keep the first integration change inactive: `shopping-mall.json` has
`ready: false`, and `frontend/scripts/staging-private-asset-catalogs.json` does
**not** list `frontend/scripts/staging-shopping-mall.json`. This separates a
prepared candidate from delivered content. The current fast staging receiver
does not verify every optional object before publishing; the older
`auto_activate.py` path does. Deferring this entry also keeps a missing candidate
out of that older verifier and other consumers of the active registry.

1. Merge the reviewed source, standalone manifest, public recipient certificate
   and authorization workflow. Retain the matching `private.pem` on the private
   export host. A relevant main push starts **Authorize private shopping mall
   assets**. Pull requests only validate the manifest and run offline tests.
2. Check the authorization run's head SHA against the approved manifest. Each
   `shopping-mall-ticket-BATCH-RUN-ATTEMPT` artifact contains only
   `batch-BATCH.cms`. Download and extract tickets privately, then send the
   matching current batch before its fifteen-minute grant expires. Process
   available batches as they finish instead of waiting for every matrix job if
   the queue is long. Keep a separate receipt per batch when sending separately.
3. Require complete remote readback for **every** current manifest digest and
   byte count. A successful PUT, local validation or ticket artifact is not that
   receipt. After all readbacks succeed, make a focused registration change:
   append exactly `"frontend/scripts/staging-shopping-mall.json"` to
   `frontend/scripts/staging-private-asset-catalogs.json`. Keep the descriptor's
   `ready: false` until the server hydration helper has been installed.
4. The receiver invokes the root-owned
   `/usr/local/lib/avensky/staging_game.py`; committing its updated source does
   not replace that installed program. Have the authorized staging operator
   install the reviewed helper through the existing host maintenance path,
   preserving the read-only `avensky-staging-reader` identity. The helper must
   verify and atomically place the exact private collision object in the
   existing game data mount before a mall-enabled game restart. The restricted
   frontend publishing key is not a host maintenance connection.
5. Once delivery, registration and helper installation are established, change
   the same descriptor to `ready: true` in the focused activation change. Verify
   the matching staging deployment, authenticated model/texture requests,
   collision hydration and the generated walking review separately.

On the host holding the matching private export tree and recipient key:

```sh
python3 scripts/assets/shopping_mall_delivery.py validate /private/mall-exports
python3 scripts/assets/shopping_mall_delivery.py send /private/mall-exports /private/mall-tickets \
  --key /private/mall-recipient/private.pem \
  --batch 0 --receipt /private/mall-receipts/batch-0.json
```

Repeat `--batch` for a selected group, or omit it when all current tickets are
present and fresh. The sender checks every selected source and ticket before
writing, creates immutable digest objects conditionally, and fully reads back
each object. Successful receipts have `verified: true`, `status: "verified"`
and matching object rows. Preserve all batch receipts and compare their union
against the standalone manifest before registration. After any manifest or
recipient change, use a new authorization run for that revision; artifact
retention does not extend grant validity.

With the GitHub connector, list the selected run's artifacts, including all
pages, and use **Download workflow artifact** for each exact ticket artifact.
The connector returns a reusable ZIP file reference; move its bytes to the
private export host and extract the expected CMS member there. The connector's
generic UTF-8 `fetch` operation cannot download an artifact ZIP. No GitHub CLI
token or new AWS credential is required when this download route is available.

## World Builder delivery and original ZIP backup

### Recover the existing animated tree pilot

The [tree recovery workflow](../../.github/workflows/animated-tree-recovery.yml)
reads only the six pinned Birch 1 and Pine 3 LOD digest objects. It reuses the
existing staging publisher with a **GetObject-only** session, verifies every
complete GLB by header, byte count and SHA-256, then encrypts six GET grants to
the reviewed `animated-tree-recovery-recipient.pem`. The public artifact contains
only encrypted grants; a separate artifact contains nonsecret verification
metadata. No model bytes, private keys, plaintext URLs or write grants enter
either artifact. Catalog revisions and storage objects remain unchanged.

Changes to the focused workflow, helper, tests or public certificate on main
start the check. Pull requests run only offline tests. Keep the matching private
key outside Git. Download the `animated-tree-ticket-RUN-ATTEMPT` artifact and
extract its CMS file privately, then run from the matching current checkout:

```sh
python3 scripts/assets/animated_tree_recovery.py recover \
  --ticket /private/tree-ticket/animated-tree-recovery.cms \
  --key /private/tree-recipient/private.pem \
  --output /private/animated-trees \
  --receipt /private/animated-trees/recovery.json
```

Recovery preserves each `/models/...` relative path, performs a complete local
hash check, and never overwrites a mismatched existing file. Grants last at most
15 minutes and can end sooner with the underlying role session. For expiration,
rerun the matching workflow's `recover` job and download its new attempt; artifact
retention does not extend grants. Reuse the matching private key. After a catalog
or certificate change, use a new current-main run. If that key is unavailable,
create a new local recipient and review only its public certificate change.

The previously inventoried **River Mountains / River Pass** source used the older
`staging/source/river-pass/` operator route. Its archive is not represented by the
newer generic `World-Sources-Index.json`. Check its existing receipt or exact source
prefix before scheduling another transfer: [River Mountains source recovery](../../docs/assets/RIVER_MOUNTAINS_SOURCE.md).

[World asset delivery](../../.github/workflows/world-delivery.yml) checks the model manifest on pull requests. On matching main changes it reads all registered private World Builder GLBs, including referenced LODs and fallbacks, with exact-key GitHub OIDC sessions. A separate report tracks storage availability without delaying unrelated frontend releases. A push with `[check-sources]` in its commit message or a manual run also checks the Rainy Urban City source ZIP and looks for a reviewed city package if necessary. No ZIP contents go into the public report.

The check tries the SHA-256 object and both named paths in gateway order, falling back only after 403 or 404. A 403 might mean either missing data or restricted access. A corrupt first response blocks fallback. The check reports storage bytes as seen by the publisher. Verify the authenticated staging route separately, particularly for releases with pinned layouts. Tracked files and user-installed local packs have separate delivery paths.

To repair Three Cities, place the approved Avensky-TriCity.zip or Avensky-American-Cities.zip in the private archive using the sender below, or under its exact name in `staging/objects/`. Run World asset delivery manually on main and enable **repair**. The job matches the complete source to a reviewed digest, checks selected members against the active catalog and creates immutable runtime objects only for unresolved entries. No arbitrary ZIP is executed or extracted. The job verifies new objects by full download. Existing objects are never replaced.

### Back up original assets before leaving a sync provider

Use a dedicated, fully downloaded game ZIP folder. Include every volume of split downloads. The tool handles files ending in .zip up to 5,000,000,000 bytes each. Other file types, cloud-only items outside that folder and multipart formats like .z01 need separate coverage. Archive byte verification preserves the selected files and does not certify that a vendor pack is complete.

From the main checkout on the computer holding the files, use Python 3.11+, GitHub CLI authenticated to github.com with workflow dispatch access, and OpenSSL 3. On Windows substitute `py -3` for `python3`.

```sh
python3 scripts/assets/original_archives.py --source "/path/to/game-zips" --show-files
python3 scripts/assets/archive_tickets.py publish "/path/to/game-zips"
```

The first command inventories locally. The second requests short-lived encrypted grants and sends data directly to private storage. Only hashes, byte counts, file kinds, a public certificate and a request ID enter the ticket workflow. A retry verifies existing ZIPs and skips their upload. Save the final index ID separately. If a transfer stalls, retry with a new grant or use the operator route. Keep private filenames out of public job logs.

| Private key under staging/objects/ | Use |
| --- | --- |
| `<sha256>` | Runtime model |
| `originals/sha256/<sha256>.zip` | One immutable copy per unique ZIP |
| `originals/indexes/<sha256>.json` | Verified relative paths, byte lengths and archive digests for one backup |

For an operator with existing AWS CLI v2 access, use `python3 scripts/assets/original_archives.py --source "/path/to/game-zips" --upload` instead. Verify and restore with the operator identity into an empty directory with enough room for the downloads and the restored files.

```sh
python3 scripts/assets/original_archives.py --verify-index "$INDEX_SHA" --restore "/private/restore-test"
```

Compare the restored file list to the provider inventory, check multipart sets and open representative projects before retiring any source. Keep an independent copy. The backup performs no deletes, permission changes on existing objects or changes to game database records.

### OneDrive Assets folder and large original files

Use `asset_tree.py` for a mixed collection or any source over 5 GB. The original ZIP-only commands above remain available for version 1 backups. Version 2 stores file bytes and relative paths, including duplicate paths to identical content, empty files, split downloads, licenses, textures and loose models. Empty directories, permissions, version history and cloud sharing links are outside its scope. Back up only the dedicated game folder. All regular files under that folder are included.

On Windows, select the synced **Assets** folder in your personal OneDrive. Confirm the path on your computer before publishing. Use Python 3.11 or newer, OpenSSL 3 and a GitHub CLI session authorized to run Avensky workflows. From the current main checkout in PowerShell, start with a local inventory.

```powershell
$assets = Join-Path $env:OneDriveConsumer 'Assets'
py -3 scripts/assets/asset_tree.py inventory "$assets"
```

If the variable is empty, set `$assets` to the full folder path in File Explorer. Inventory only reads file metadata. Optional `inventory "$assets" --compare-city` opens the all-versions american-city-packs.zip and compares nested ZIP bytes by SHA-256 with the three individual district downloads. It can trigger downloads. Identical art in different packaging will not match. Both the bundle and standalone copies stay selected. Keep all 1K, 2K and 4K sources. The runtime detail setting is independent.

After reviewing the totals and confirming the scope, make those files available offline and wait for sync to finish. Run the following command when ready to send the files.

```powershell
py -3 scripts/assets/asset_tree.py publish "$assets"
```

The sender uses the existing encrypted GitHub tickets. ZIPs up to 512 MiB can reuse the version 1 ZIP key. Other large files use independent 256 MiB parts under `staging/objects/originals/parts/<sha256>.part`. Small loose files share parts. This is application-level multipart storage. A large original is reassembled during recovery and has no single downloadable object. Splitting does not alter the original. The workstation needs space for the locally available originals and roughly 1 GiB of temporary data.

Every part is conditionally created and read back. If interrupted, rerun the same publish command. It reads existing parts again and skips verified uploads. This costs bandwidth, including for retries. If an individual transfer cannot fit the ticket window, stop and retain the originals. The index is written only after verifying the source files again. Save the final recovery index ID separately. Never share grants, keys or signed URLs.

For recovery use the existing approved AWS CLI operator identity on a host with room for the complete restored collection and temporary parts. Choose a new destination on the same filesystem as its parent. Substitute the printed index ID.

```sh
python3 scripts/assets/asset_tree.py restore "$INDEX_SHA" /private/assets-restore
```

The restore checks the index digest and each downloaded object, then verifies every reconstructed file before installing the tree. Compare with the OneDrive inventory and open representative projects with their textures before retiring any storage. Keep an independent backup. This process leaves the source and staging runtime unchanged.

## Back up personal OneDrive from a phone

Use a private terminal on a trusted cloud host that can stay running. The host streams the bytes and the phone handles sign-in. Use a persistent session such as tmux. Keep the terminal private. Never send a device code, bearer token, signed link or recovery ID to a public workflow, chat or issue.

1. Use an app registration you control in [Microsoft Entra](https://entra.microsoft.com/). Choose an account type supporting personal Microsoft accounts. Under Authentication enable [public client flows](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration). Set Microsoft Graph delegated Files.Read permission. Use the application (client) ID. No client secret is needed. Microsoft grants read access across your files. This tool restricts traversal to Assets and rejects shared shortcuts. MSAL retains sign-in tokens in process memory for renewal.
2. Start in a current checkout of Avensky on the host with Python 3.11+, at least 1 GiB free for temporary data and outbound HTTPS. The GitHub sender uses the existing authenticated gh CLI with workflow dispatch access and OpenSSL 3. An approved staging writer with AWS CLI v2 can substitute operator for github. Keep the runtime reader read-only.
3. Start with one small folder. Replace the example application ID and folder with your own. Omit --publish github for inventory only.

```sh
python3 -m venv "$HOME/.venv-avensky-backup"
. "$HOME/.venv-avensky-backup/bin/activate"
python -m pip install 'msal>=1.31,<2'
export AVENSKY_ONEDRIVE_CLIENT_ID='your-public-application-id'
python scripts/assets/onedrive_assets.py --folder 'Assets/Environment' --publish github
```

Open [Microsoft device sign-in](https://microsoft.com/devicelogin) on your phone. Enter only the code from your own terminal and confirm the app and account. Review counts and sizes before typing BACKUP. Press Enter to stop. For a separately reviewed inventory, supply --inventory-id with the exact printed inventory hash. A mismatch stops publication. The default folder is the entire Assets tree. Review it for unrelated files before expanding scope.

Save the final recovery index ID privately. Use the restore command above with a new destination and check the restored Assets subfolder before scaling up. Every object is read back and checked. The tool rechecks the source inventory before sending the index. An interruption can leave verified parts without an index. Rerunning reads OneDrive bytes again and reuses matching stored objects. Budget for bandwidth and keep the source until you have tested recovery and have an independent backup. The tool never deletes files or changes the live game.
