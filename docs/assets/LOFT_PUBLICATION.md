# Reviewed Loft publication route

**Status: all fourteen private objects passed complete GET readback.** After the
owner approved the exact private destination and scope, authorization run
[49083006718](https://github.com/Avensky/Avensky/actions/runs/49083006718), attempt 1,
issued the two tickets from main commit
`5fd91a3236a02fb4235c42578be9fa371810d8b1`. The sender verified all 29,039,800 bytes
between 2026-12-13 07:42:37 and 07:44:25 UTC.

This focused activation registers `frontend/scripts/staging-loft-interior-13.json`
in the private staging release. The [source-safe readback receipt](loft-publication-readback.json)
contains all fourteen exact logical paths, storage keys, expected and observed
byte counts and SHA-256 values. Its file SHA-256 is
`a6af25a4892c0c39780e40257096e911ab0ee4131dafb2a950c8a01393be931a`.
The receipt's `activation: "not requested"` describes the sender's transfer
stage; this later registry change performs activation. Authenticated game
requests, visual acceptance and physical-device performance remain separate checks.

The existing 22 Gray House/Loft furniture identities, 16 floor-placement garage
bindings and six explicit mounting/layering restrictions remain unchanged.
The shell remains world-only. No Corner Hotel conversion or other interior
collection is installed by this change.

## Verified transfer scope

| Field | Reviewed value |
| --- | --- |
| Private destination | `s3://caring-vegan/staging/objects/<sha256>` in `us-west-2` |
| Scope | The 14 GLBs in `frontend/scripts/staging-loft-interior-13.json` |
| Total source bytes | 29,039,800 |
| Canonical manifest SHA-256 | `abc30b8b4d6f3dcdf06839bddea036405c8631b5096e6c43391ec5dafb4289d3` |
| Logical URL prefix | `/models/interiors/loft13/` |
| Batches | `00`: 8 immutable keys; `01`: 6 immutable keys |
| Authorization | Existing staging publisher role; exact-key session policy |
| Copies | One immutable digest object per GLB; no named browsing copy |
| Result required before activation | All 14 complete GET readbacks match exact byte counts and SHA-256 |

The 14 objects are the shell, sofa, armchair, dining table, coffee table,
bookshelf, TV console, low cabinet, kitchen island, kitchen stool set,
refrigerator, robot lamp, rug and dining chair. The approved set excludes the
separate Corner Hotel conversion and every other interior collection.

The publisher pins both the exact allowed logical paths and the canonical hash
of their URL/hash/size mapping. Whitespace or row ordering does not change the
canonical hash. Any changed model, additional asset or byte count requires a
separate reviewed publisher revision; there is no CLI scope override.

## Activation checks

The focused release regression binds the fourteen registered paths to the
complete readback receipt and confirms that all 22 shared furniture identities
still resolve to their original revisions. Existing checks retain the 16
eligible garage objects, six placement restrictions and missing-asset behavior.

| Executed check | Result |
| --- | --- |
| `node --test tests/cloud-assets.test.mjs tests/interior-shared-placement.test.mjs tests/loft-interior-13.test.mjs` from `frontend/` | 27 passed |
| `node --test scripts/world-delivery-scope.test.mjs` | 7 passed |
| `node scripts/world-delivery-scope.mjs` | 302 total paths; exactly 14 Loft paths and 29,039,800 Loft bytes |
| `git diff --check` | Passed |

These are local release/editor regressions and the recorded private-storage
readbacks. They do not establish fresh authenticated browser loading,
multiplayer traversal or physical-device performance.

## Work that is safe before destination approval

These commands are offline. They do not request credentials, generate a
recipient, open storage connections or activate models:

```sh
python3 scripts/assets/loft_delivery.py plan
python3 scripts/assets/loft_delivery.py validate-local /private/loft-export
python3 -m unittest discover -s scripts/assets -p test_loft_delivery.py -v
```

`validate-local` finds each exact reviewed GLB under the supplied export folder
and verifies its glTF 2 header, declared length, full SHA-256 and byte count. It
rejects missing, ambiguous or escaping-symlink sources. Local validation is
preparation evidence; it does not establish remote delivery.

The offline tests use fabricated GLBs, a mocked CMS boundary and fake storage.
They create no delivery recipient or real key and do not load the AWS SDK. They
cover scope changes, all-source/all-ticket preflight, exact request binding,
conditional immutable writes, existing-key readback, corrupt data, secret-free
failure receipts and the dormant workflow boundary.

## Authorization after explicit destination approval

1. Retain the reviewed export on a private sender host that can reach the
   existing private storage endpoint. Supply a reviewed public PEM certificate
   for a matching private key retained on that sender. The certificate must be
   valid for at least the next 15 minutes. This publisher never generates or
   commits a key or recipient certificate.
2. Manually dispatch **Authorize reviewed private Loft upload**
   (`.github/workflows/loft-upload.yml`) on current `main`. Supply the approved
   request label, the exact canonical manifest hash above and the base64 public
   certificate. Set `destination_approved` only after the owner has approved
   this destination and scope. It defaults to false.
3. The workflow validates the pinned catalog offline, uses the established
   `STAGING_ASSET_ROLE_ARN`, and issues two narrowly scoped encrypted tickets.
   It checks out the exact authorization run SHA and seals that SHA, the request
   ID, manifest hash, batch and fixed destination inside each ticket. GitHub
   receives no commercial GLB, source archive or private key.
4. Download both `loft-ticket-BATCH-RUN-ATTEMPT` artifacts from that same run and
   attempt into a private sender directory. They contain only `00.cms` and
   `01.cms`. Keep the ticket files private. The 15-minute grant lifetime is not
   extended by the one-day artifact retention.

This workflow has **only `workflow_dispatch`**. There is no authorization on
push, pull request or schedule. A source merge alone cannot issue a Loft ticket.
The existing private-publisher CI discovers the offline tests on a code PR.

## Send and verify after authorization

Use the request label and full source SHA from the exact authorization run:

```sh
python3 scripts/assets/loft_delivery.py send /private/loft-export /private/loft-tickets \
  --key /private/loft-recipient/private.pem \
  --request-id APPROVED_REQUEST_ID \
  --source-commit FULL_AUTHORIZATION_RUN_SHA \
  --catalog-sha256 abc30b8b4d6f3dcdf06839bddea036405c8631b5096e6c43391ec5dafb4289d3 \
  --receipt /private/loft-readback.json
```

The sender verifies every local GLB and both decrypted ticket bindings before
its first storage request. It accepts only the existing private storage host
and exact digest keys. Uploads use `If-None-Match: *`, the bound SHA-256 checksum
and `bucket-owner-full-control`. The sender follows each successful or already
existing object with a complete GET, exact length check and full SHA-256 hash.
Redirects are disabled.

Each successful readback is recorded immediately in the receipt without grant
URLs or credentials. A later failure stops the transfer and leaves `complete`
false while preserving verified objects. On retry, retain the original bytes
and matching key, request fresh tickets for the same reviewed revision, and
run the same sender. Existing immutable objects still require full readback.

The wrapper reuses `marina_delivery` for exact-key policies and ticket URL
validation, `staging_upload` for local GLB verification, and
`wardrobe_delivery` for conditional upload and full readback. Its small CMS
envelope uses the same OpenSSL AES-GCM transport while keeping the exact
request binding encrypted with the grants.

## Activation and building fit remain separate

A complete receipt is necessary delivery evidence. The focused registry change
now includes those exact verified objects in the staging release, while
authenticated game requests and converted-building completion remain separate.
The shared furniture bridge preserves its installed-release gate: unavailable
saved copies remain removable placeholders.

The Corner Hotel's converted host, circulation, common access and converted
colliders remain separate from this 14-object module transfer. See
[the Loft integration record](LOFT_INTERIOR_13.md) and
[the host assignment register](LOFT_HOST_ASSIGNMENTS.md).
