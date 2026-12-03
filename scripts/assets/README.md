# Publishing private staging assets

Avensky keeps code, asset paths and SHA-256 release metadata in public GitHub. **Commercial GLBs, FBXs, source textures and raw license-controlled exports remain private**. Never commit vendor-owned bytes or put them into GitHub Actions artifacts.

The uploader replaces collection-specific upload scripts and supports both list-based URL/hash/size manifests (the fitted hair pack) and URL-to-hash/size mappings (existing fitted garments). New hairstyles, dresses, accessories, character donors, and textures can use the same uploader after their metadata is approved.

It checks each export's hash and exact byte count, rejects incomplete GLBs and unsafe paths, and uploads only to immutable private S3 keys under `staging/objects/` using AWS profile `avensky-lightsail`. Existing keys are not overwritten. **Staging deploys no longer require an independent approval/verification ceremony per release**; a missing asset can fail that preview while the site and other updates still deploy. Keep restricted source files private, and follow the original creator's terms for the permitted scope of evaluation.

For routine hair and top releases, the fitting agent can [publish the next pack directly](#publish-the-next-pack) from its cloud workspace. The staging environment already supplies the publisher role. Use the host route below for an export that is already on the operator host.

## Publish from the connected staging server

**Where the connection lives.** The staging game streams released models from the private Lightsail bucket. Its HTTP gateway accepts GET and HEAD. GitHub's deployment key runs a restricted site/game receiver. For model uploads, use an authorized operator shell on the connected host or the existing authoring publisher. The shell's AWS identity needs permission to put the one new object. A working garage proves that reads work. It does not establish which identity can write.

**GitHub staging configuration.** The environment secret is `RELEASE_SSH_KEY`. Its matching variables are `RELEASE_HOST`, `RELEASE_KNOWN_HOSTS` and `RELEASE_USER`. The separate `STAGING_PLAYER_ONBOARDING` variable controls sign-in behavior. The receiver accepts only `publish-frontend` and `publish-staging-with-game` for a commit. A successful site publish confirms the website and release metadata. Record a separate object receipt for each private model.

**From a phone.** For an upload-ready delivery, extract the private package in Files. The **objects** directory contains the exported GLBs named with their exact catalog SHA-256. An operator signed into the Lightsail console can open the private bucket’s `staging/objects/` prefix and add the missing files inside that directory. Check each key first and skip existing objects. Keep the bucket’s existing private permissions. Use the receipt checks below. For a preview on just that device, the game accepts the same file through **Preview from Files**. No desktop install is required.

1. From an authorized workstation, use the team's configured SSH alias to copy the fitted export and its small release manifest into a private directory owned by the operator, outside the served site. The Flora delivery package contains a single-model staging manifest and a copy of this uploader. For this host-based route, the operator needs the fitted bytes on that host. Record the approved host alias and role in the team's private infrastructure notes. Keep credentials out of Git, CI logs and chat.
2. On that host, use the existing AWS CLI identity. `aws sts get-caller-identity` identifies the principal locally when STS is available. The following commands run from the extracted package. The first validates the GLB header, length and digest. The second conditionally creates exactly the listed object under `staging/objects/<sha256>`. For a named publisher profile, replace `--server-identity` with `--profile avensky-lightsail`.

```sh
python3 staging_upload.py --source models --manifest catalog.json --server-identity
python3 staging_upload.py --source models --manifest catalog.json --server-identity --upload
```

3. Verify the remote length and checksum. The uploader supplies an S3 SHA-256 checksum. S3 returns the digest in base64. Compare both values with the manifest. If the server returns an existing-object precondition, use the same verification. For a legacy object with no stored checksum, download it to a private temporary file with the reader identity and hash those bytes.

```sh
digest=$(python3 -c 'import json; print(json.load(open("catalog.json"))[0]["sha256"])')
python3 -c 'import base64,json; e=json.load(open("catalog.json"))[0]; print(e["size"],base64.b64encode(bytes.fromhex(e["sha256"])).decode())'
aws s3api head-object --region us-west-2 --bucket caring-vegan --key "staging/objects/$digest" --checksum-mode ENABLED --query '[ContentLength,ChecksumSHA256]'
```

4. Add the matching row to the registered catalog and merge the focused PR. Staging can install these release coordinates before the upload succeeds. Record a pending upload in the release notes so another agent can finish it. Once the bytes and website are both published, open the style while signed in. Inspect its request in the Network panel. Check the release ID, HTTP 200 and byte length. To confirm the served hash in the signed-in browser, paste that request's same-origin URL into the following snippet. Keep session cookies on the host.

```js
const res = await fetch(prompt("Paste the staging model URL"));
if (!res.ok) throw Error(String(res.status));
const bytes = await res.arrayBuffer();
const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
console.log(bytes.byteLength, Array.from(hash, n => n.toString(16).padStart(2, "0")).join(""));
```

| Observation | Next step |
| --- | --- |
| An agent has GitHub and can open sign-in, but has no server shell or publisher profile | Transfer the private package through the authorized operator session. Reuse the configured host or the Windows publisher below. |
| The server can stream a model, but an upload returns AccessDenied | Check the [publisher identity and upload policy](#upload-returns-accessdenied). Keep the player-facing gateway read-only. |
| The browser returns 401 | Sign in normally, then repeat the same-origin model request. |
| A new model is missing after deploy | Compare the release's logical path, digest and size with the durable object and staging request. Check deployment and object publication separately. |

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

1. In the AWS account that owns `caring-vegan`, an IAM administrator runs [enable-wardrobe-role.sh](enable-wardrobe-role.sh) in AWS CloudShell. This sets up a dedicated role for Avensky’s main branch to read and write only `staging/objects/*`. It reuses an existing GitHub OIDC provider or creates one. For a previously created publisher role with this trust and grant, use its ARN directly. The game reader and deployment SSH key serve separate purposes.
2. In the **Avensky/Avensky** repository, open **Settings → Environments → staging → Environment variables**. Set `STAGING_ASSET_ROLE_ARN` to the role ARN. A repository Actions variable of the same name also works. The first job reads the configuration inside staging. The signing job uses the trusted main-branch OIDC subject. For accounts with customized GitHub OIDC subjects, set the trust to the actual main-branch subject. The setup script uses this repository’s immutable owner and repository IDs.
3. Run the private publisher below to confirm access. A successful ticket job authorizes delivery. The local publisher prints a confirmation for each model only after reading both objects back and hashing the actual bytes.

### Publish the next pack

On the machine holding the private fits, use Python 3.11+, OpenSSL 3 and a GitHub CLI session with permission to dispatch workflows and download artifacts. From a checkout of the approved main catalog, run:

```sh
python3 scripts/assets/wardrobe_delivery.py publish /private/Avensky-Staging-Wardrobe-Pack.zip
```

The command checks the whole pack, requests a short-lived grant from GitHub Actions, and streams the GLBs **directly to the private bucket**. It accepts both the game ZIP and the named-folder ZIP. Existing correct objects pass readback and mismatches fail. Rerun after an interruption. For automatic delivery during fitting, add `--publish` to the existing `wardrobe_pack.py --source DIR --output PACK.zip` build command. For a single new or revised item, add `--only ID` to the build command, using its approved catalog ID (for example, `--only Iris_01`). Repeat the option for a small batch. Only those source GLBs are needed. Use the same selection when retrying `publish` or `send` on that ZIP. No workstation is needed when a cloud fitting agent holds the exports. The GitHub runner receives a public certificate and returns an encrypted ticket; model bytes stay on the private export machine and in the bucket.

An explicit `--only` can select any current fitted-hair catalog ID, including
`Space_Buns` and the older installed styles. Eligibility does not depend on
the UI's `previewFromFile` flag. Omitting `--only` retains the existing newer
hairstyle collection plus five tops, so existing full-pack deliveries do not
suddenly require the older assets. Pending replacements may target any
current wardrobe URL and still require verification before catalog promotion.

To stage replacements while testers continue using the current fits, put the proposed URL-to-{SHA-256, size} mappings in `packages/wardrobe-catalog/pending-wardrobe.json` using the same `sha256` and `size` fields as the runtime manifest. Only existing wardrobe URLs are accepted. Include the manifest and the public delivery certificate in the preparatory merge. Add `--pending` to the pack builder and to `publish` or `send`. After both object readbacks succeed, promote those exact hashes and sizes in the runtime catalog, refresh their preview cards, and remove the promoted entries. Remove the pending file when it is empty.

For an agent with a GitHub connector and no authenticated local `gh` session:

1. Run `python3 scripts/assets/wardrobe_delivery.py recipient /private/this-release` in a new private directory. Copy **only** its `recipient.pem` to `scripts/assets/upload-recipient.pem` in the focused catalog PR. Keep `private.pem` with the private pack. Merging the public certificate into main triggers **Authorize private wardrobe upload**. The same job can be re-run from Actions if the ticket expires while the recipient certificate is valid.
2. Download the matching run’s `wardrobe-ticket` artifact and extract `ticket.cms`. Run `python3 scripts/assets/wardrobe_delivery.py send /private/pack.zip /private/this-release/private.pem /private/ticket.cms`. Record the verified filenames and any failures. A lost private key requires a fresh recipient. Upload links expire after fifteen minutes.

For recovery, pass that same private ticket and key to
`recover_private_hair.py --fetch --ticket /private/ticket.cms --key
/private/this-release/private.pem --exports /private/exports --only Space_Buns`.
This uses only the exact catalog digest's GET grant and verifies the downloaded
bytes before installing them. It never sends an upload. See the
[GitHub-only recovery handoff](../../docs/GITHUB_ONLY_HANDOFF.md#recovery-with-the-existing-publisher-ticket).

For a manual Lightsail upload, build a second ZIP with `wardrobe_pack.py --source DIR --output Folders.zip --folders-only`. Extract it, open **Lightsail → Storage → caring-vegan → Objects → staging → objects**, then upload the two directories. This adds the named copies for a batch whose game keys are already present. The original game ZIP continues to work with **Load wardrobe pack**.

### Organize a verified manual upload inside Lightsail

For a batch already uploaded under its full digest keys, the **Organize verified staging wardrobe** workflow copies the model data inside S3. Its input is `scripts/assets/verified-wardrobe-sources.json`. Each entry maps a catalog SHA-256 to the quoted ETag from the same successful full-object GET used to verify its size and SHA-256. An ETag alone cannot establish that the model matches the catalog.

Merge the receipts into main to start the copy, or rerun the workflow for the current receipts. It uses the staging publisher role, pins the source ETag for each copy, creates the named key conditionally, and requires the destination's full SHA-256 and size to match. A changed source or mismatched destination fails verification. A direct export still uses the private pack publisher above. Both PUT and COPY send the Lightsail ownership setting `bucket-owner-full-control`. The direct upload includes it in the signed headers. See the [Lightsail upload instructions](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-uploading-files-to-a-bucket.html) and [Lightsail copy instructions](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-copying-moving-bucket-objects.html).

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
