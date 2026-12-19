# River Mountains source recovery

The user owns the [River Mountains Scene](https://www.cgtrader.com/3d-models/exterior/landscape/river-mountains-scene). The earlier `avensky_terrain_intake.py` used a separate source route from the newer mixed-file backup tool. Preserve that distinction when looking for an existing import.

## Evidence already recovered

The user-confirmed OneDrive-relative folder is `Assets\Lisenced\evironment\river pass`. Preserve the existing spelling. `Avensky-terrain-inventory.json`, saved December 7, 2026 in Los Angeles (December 8 UTC), records:

| Source | Bytes | Inspected contents |
| --- | ---: | --- |
| `Blend.rar` | 667,458,444 | `Scene 91.blend` |
| `Textures.rar` | 463,554,076 | 60 JPGs, 10 PNGs, `Textures/Pine leaves/Pine.blend`, a Blender backup and text |

This is evidence of local source inspection. It is not a storage readback or proof of runtime activation.

The earlier intake packed the complete `river pass` folder into a deterministic ZIP, then used:

```text
s3://caring-vegan/staging/source/river-pass/<archive-sha256>/river pass.zip
```

Its existing operator profile was `avensky-lightsail`, in `us-west-2`. Its optional `terrain-receipt.json` has a `river` record with `uri`, `bytes`, `sha256` and `full_readback_verified`. A previously written boolean is historical evidence; verify the stored bytes again before recovery. The current 13-path `World-Sources-Index.json` uses `staging/objects/originals/` and does not cover this separate source prefix.

As of this audit, the exact completed River transfer receipt has not been recovered and no River Mountains runtime catalog has been identified. Do not describe the source as missing from storage or activate assets based only on the local inventory.

## Read-only verification of the existing transfer

Run from an up-to-date Avensky checkout on the established operator host. This uses its existing AWS CLI profile; it does not request new credentials, upload bytes, change permissions or change the game. The script only lists `staging/source/river-pass/`, reads metadata, and streams the selected ZIP through SHA-256.

If the earlier receipt is available, use it to select the exact object without bucket listing:

```powershell
py -3 .\scripts\assets\verify_river_source.py --receipt .\terrain-receipt.json --output "$env:TEMP\Avensky-river-source-verification.json"
```

If the receipt is unavailable, find the existing object within the established source prefix. A single candidate is fully verified; multiple candidates stop and require a receipt or known digest. No new archive is created or uploaded.

```powershell
py -3 .\scripts\assets\verify_river_source.py --output "$env:TEMP\Avensky-river-source-verification.json"
```

`--list` limits the command to source metadata. `--sha256 <known-archive-digest>` selects a known exact object without listing. A full check reads approximately 1.1 GB from storage for the inventoried source. An interrupted read or a hash mismatch is a failed verification.

| Report | Meaning |
| --- | --- |
| `verified: true` | Full remote length, SHA-256, digest key, and ZIP signature agree. Source storage is verified; runtime activation is still separate. |
| `located_not_verified` | Matching source keys were found, but archive bytes were not checked. |
| `no_source_candidate_in_this_prefix` | A successful, complete listing found no exact River archive key in this prefix. Other routes were not checked. |
| `storage_access_denied` | This identity could not establish the requested read. A 403 is not proof that an object is absent. |
| `multiple_sources_choose_receipt_or_digest` | More than one historical source version exists. Select the intended existing version; do not replace one. |

The committed publisher setup grants GitHub access to `staging/objects/*`. It does not establish access to this older `staging/source/*` route. A restricted session policy cannot add permissions. Use the existing authorized operator identity for this source and keep the game reader GET/HEAD only.

## Recovery and preparation after verification

Use the exact verified key and byte count for a private restore. Keep the original archive and vendor contents outside public git and Actions artifacts. Inspect `Scene 91.blend` and its linked textures, then select a small set of bank rocks, cliff rocks, vegetation and materials for measured derivatives. Do not export the complete scene as one runtime model.

Track three independent states: source archive verified in storage, derivatives prepared and verified, and catalog/runtime activation. The river shading and lighting milestone does not establish any of these paid-source activation states by itself. A general forest purchase is not a prerequisite; the recovered inventory does not establish a giant sequoia model.
