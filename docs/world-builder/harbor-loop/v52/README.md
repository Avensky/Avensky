# Harbor Loop V52

V52 is a development checkpoint of the 1:1 Coronado–Silver Strand–Palm Avenue–I‑5 loop for the shared `binational_practice` world. The shared map source is `work/coronado-sweetwater-bay-crossings` at `9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac`. This revision keeps the 1:1 Glorietta landing in place. Native wheel contact, a full powered lap, and a live staging drive have separate acceptance criteria.

## Recovery

Use a trusted private copy of each checkpoint archive on Linux x86-64 with Python 3.11 or newer. From the game checkout, run the following in a directory with space for the reconstructed collision pack. The SHA-256 argument pins the V52 archive before the restore runs its bundled native test.

```sh
python scripts/world/restore_harbor_loop_checkpoint.py \
  Avensky-Harbor-Loop-V50-Crossings-Checkpoint.zip \
  Avensky-Harbor-Loop-V51-Junction-Checkpoint.zip \
  Avensky-Harbor-Loop-V52-Integration-Checkpoint.zip \
  --v52-sha256 eac67761110812b4c203bb4cc4e583a5452c41179bfc7a1cb4a88354b7d4fd4b \
  --powered v52-joined-counterclockwise-38056 --output harbor-v52.bin
```

The expected collision SHA-256 is `d283201e646ddb75457d0eb00913bd3d8edb9165b282b458bfc3f636c4907dce`. Use a fresh output path. To repeat the complete powered suite, supply `--powered all`.

## Terrain

The accompanying `silver-strand-v52-terrain.glb` contains 84 new or revised game terrain tiles at 1 m spacing. Positions use the checkpoint’s world-local metre frame. Each node identifies its 10 m cell. These are replacement surfaces for the matching reviewed tiles. The private collision checkpoint also identifies retired pavement at the outer verge. Production materials, tile streaming, and release activation remain the responsibility of the normal regional map loader.

Reproduce the GLB from the verified archive with:

```sh
python scripts/world/export_strand_terrain.py Avensky-Harbor-Loop-V52-Integration-Checkpoint.zip strand.glb
```

Expected GLB SHA-256 is `7053f90df6097344c6aae4a672a7acafcedc10b34e1135bff90fe2217d832048`. The export consists of derived game positions and indices. Source lidar measurements and private native binaries stay in the private checkpoint.

## Validation and release holds

| Check | V52 result |
| --- | --- |
| Route coverage in both directions | 77,744 of 89,985 samples, up 520 from V51 |
| Native wheel contacts | 310,976 passing |
| Powered BRZ fixtures | 225 passed, including the 184 inherited cases |
| Complete V51 gaps closed | 11 |
| Samples still held | 12,241 in 103 intervals; three former gaps now have several smaller gaps |
| New geometry | 58 ground cells and 114 bridge-deck-only cells |
| Tile seams | 521 checked, maximum difference 1.76 mm |
| Normal-world staging and device | Full two-direction lap, multiplayer reconnect and physical-device drive outstanding |

A paired 1 m road regrade caused a wheel-contact regression at native replay frame 71,658. Its geometry is excluded. Additional blocked locations include the L Street/I‑5 grade separation and shoreline sections with incomplete surveyed support. The west landing, the separate Bayshore Bikeway work, and the BRZ brake port each retain their existing owners. Keep this candidate out of staging until the full route and normal-world admission have been verified.
