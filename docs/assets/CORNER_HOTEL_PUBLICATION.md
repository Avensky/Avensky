# Corner Hotel candidate: inactive private publisher

The Corner Hotel candidate has a separate four-object publication scope.
Destination approval for these objects has **not** been given, and this
preparation does not issue grants, transfer data, register delivery, or activate
the candidate. The original fourteen-object Loft manifest, publisher and upload
workflow remain unchanged.

The [pending manifest](../../frontend/scripts/pending-corner-hotel-access.json)
contains only logical URLs, full SHA-256 digests and byte counts. It remains
outside `frontend/scripts/staging-private-asset-catalogs.json`. The public
`corner-hotel-access.json` descriptor remains `ready: false`, with empty collider
arrays. Commercial model bytes and measured collision arrays remain private.

## Exact candidate scope

Every logical URL below begins `/models/interiors/corner-hotel-pilot/`.
Each object is stored only at `staging/objects/<its-full-sha256>` in the existing
private `caring-vegan` bucket; the sender does not create named aliases.

| Logical filename | Bytes | SHA-256 |
| --- | ---: | --- |
| `corner-hotel-loft-host.glb` | 1,037,324 | `b396f73be9871ec00f1de67ffee7c71b7788a84a3c530505462d450c091d3a92` |
| `corner-hotel-common-access.glb` | 93,548 | `d15c3b7bf29c4f5b46b301bcac6df7cfd6614c85dacdb59e4f6f8e378a295c3b` |
| `corner-hotel-loft13-two-exits.glb` | 13,087,900 | `026025f280197d586708fcc8ac7a48237049476078a6ba5622ae5478e1337224` |
| `corner-hotel-collision.v1.bin` | 503,008 | `4971095224faea0032bfae2026ea3fe5df42f56434c56d101725488a32997373` |

Total: **14,721,780 bytes**, three model assets and one private collision object.
The canonical manifest SHA-256 is
`2b2ce03395ce5d7d1ac96bc85d09521e470bd4418fbeddfbcd40438bc9c20db0`.
It is computed over the sorted URL-to-`{sha256,size}` mapping with compact JSON
separators. It is not the hash of the pretty-printed manifest file.

`scripts/assets/corner_hotel_delivery.py::load_plan` pins that canonical digest,
the byte total, and exactly those four URLs. There is one batch, `00`, with four
immutable digest keys. No command-line argument can choose a different catalog,
bucket, prefix, or additional object. A later derivative revision requires a
reviewed change to the metadata and hard pin.

## Source and generated-payload boundary

The three GLBs are the final private derivative exports with new model IDs.
The original host and fourteen Loft resources remain unchanged under their
existing identities.
Nineteen furniture placements reuse thirteen original Loft furniture resources;
those already reviewed resources are not part of this new transfer scope.

The fourth object is UTF-8 JSON served with a `.bin` logical extension, matching
the existing private collision delivery pattern. Its envelope is:

```json
{
  "format": "avensky-corner-hotel-access-collision",
  "version": 1,
  "assets": ["three full private ModelAsset records"]
}
```

That illustrative string is not a usable payload. The actual `assets` array
contains the three final model identities, exact GLB revisions, dimensions and
full measured/authored triangle arrays. It excludes the unchanged furniture.
The source `corner-hotel-private-catalog.json` also contains commercial geometry
and must stay private; it is not the public descriptor or a safe public test
fixture. The generated collision envelope has its own independent digest and
length, separate from all three GLBs and the source catalog.

The exporter/integration preparation creates the collision envelope privately.
The publisher requires its exact final bytes and does not regenerate it during
authorization or sending. Local validation checks both its digest and its
format/version, model identities, GLB revisions, finite dimensions and indexed
triangles. Missing, stale, malformed, or unrelated JSON fails before transfer.
Detailed geometry acceptance remains the responsibility of the collision
validator; passing publication tests does not prove stair traversal or visuals.

## Offline preparation

Run these from the repository root. The first two commands are read only and do
not ask for credentials, generate recipient keys, or contact storage:

```sh
python3 scripts/assets/corner_hotel_delivery.py plan
python3 scripts/assets/corner_hotel_delivery.py validate-local /private/corner-hotel-exports
python3 -m unittest discover -s scripts/assets -p test_corner_hotel_delivery.py -v
python3 -m unittest discover -s scripts/assets -p test_loft_delivery.py -v
```

The export directory must contain all four URL basenames, their logical relative
paths, or `objects/<sha256>` files. The shared locator rejects ambiguous copies
and symlinks escaping that private source directory. Local validation requires
GLB v2 headers, full SHA-256 and byte counts for every object, plus the collision
envelope checks. It never copies those bytes into this checkout.

The initial preparation passed 14 new mocked publisher tests, all 11 unchanged
Loft publisher tests, and local validation against the four exact private
exports. No remote upload/readback, grant issuance, workflow dispatch, runtime
activation or staging installation was performed by these checks.

## Manual authorization after destination approval

The [Corner Hotel upload workflow](../../.github/workflows/corner-hotel-upload.yml)
has only `workflow_dispatch`. Every job requires the dispatch to be on `main`
and `destination_approved: true`; that input defaults to false. A push, pull
request, offline test, or ordinary deployment cannot authorize this upload.

After explicit approval of this exact four-object destination and revision:

1. Review/merge the focused source and metadata changes. Retain an independently
   supplied recipient private key on the private export host and supply only its
   reviewed public PEM certificate, base64 encoded, to the manual workflow.
2. Dispatch on the approved current `main` revision with the request label,
   canonical catalog hash above, recipient certificate, and explicit destination
   approval. The workflow runs offline checks before it requests any authority.
3. The configuration job reads the established `STAGING_ASSET_ROLE_ARN` from the
   `staging` environment. The separate issuer job retains the existing trusted
   main-branch OIDC subject and uses an exact four-key session policy. No new
   storage role, wildcard object scope, delete/list permission, or game-reader
   write permission is introduced.
4. Retain the workflow's full source commit SHA. Download only its encrypted
   `corner-hotel-ticket-00-RUN-ATTEMPT` artifact and extract `00.cms` privately.
   The fifteen-minute grants expire independently of artifact retention.

The issuer reuses the unchanged audited Loft `seal_batch` helper for OpenSSL
CMS AES-GCM encryption, Marina exact-key policy/certificate/ticket checks, and
the existing wardrobe conditional sender/full readback implementation. Its
encrypted binding identifies the Corner Hotel format, request, batch, full
source commit, canonical catalog hash and fixed destination. A ticket from the
original Loft publisher cannot authorize this candidate.

## Explicit sender and receipt

After the approved workflow has supplied the matching unexpired ticket, the
authorized export host can run:

```sh
python3 scripts/assets/corner_hotel_delivery.py send /private/corner-hotel-exports /private/corner-hotel-tickets \
  --key /private/corner-hotel-recipient/private.pem \
  --receipt /private/corner-hotel-readback.json \
  --request-id APPROVED_REQUEST_LABEL \
  --source-commit FULL_AUTHORIZATION_RUN_HEAD_SHA \
  --catalog-sha256 2b2ce03395ce5d7d1ac96bc85d09521e470bd4418fbeddfbcd40438bc9c20db0
```

The sender checks every source and the complete encrypted ticket before opening
a storage connection. It rechecks each file's exact bytes immediately before
PUT, uses `If-None-Match: *`, `bucket-owner-full-control`, and the signed length
and SHA-256 checksum. Redirects are disabled. Both a new object and an already
existing immutable object require a full GET with exact byte count and complete
SHA-256 agreement. A successful PUT or HEAD alone cannot mark an object verified.

The atomic receipt records each successful full readback immediately. A later
failure preserves the verified prefix and leaves `complete: false`; signed
URLs and transport/SDK details do not enter the receipt. Retry only with the
same pinned sources and fresh matching tickets. A complete receipt requires all
four exact objects and still reports `activation: not requested`.

Delivery, asset-registry promotion, private server-collision hydration, descriptor
activation, authenticated rendering, native traversal, and device review remain
separate steps. The sender and authorization workflow perform none of those
activation steps. Installing the private collision object must preserve the
existing read-only game storage identity and use the approved host-maintenance
path, as described for the shopping mall.
