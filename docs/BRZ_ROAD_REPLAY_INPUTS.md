# DR-01 stock BRZ road replay inputs

The named I-5/SR-905 control uses road source `734b08ea2425db616b4d0e41e6132f7e1406d1a0`.
Its two directed connector lanes are 4290 and 4291. The [Road/GPS fixture](https://github.com/Avensky/Avensky/blob/2cdb09d18e4574f0aa9a34d3c7664c9f0415db1f/frontend/tests/fixtures/i5-sr905-road-release.json)
records their endpoints and support owners.

Before building a vehicle replay, run the following from the driving tools checkout.
Supply the checkout containing the two actual server input files.

```sh
node scripts/physics/check-brz-road-inputs.mjs "$REPLAY_SOURCE"
```

Node 24.24.0 returned 0 on files extracted from the road source above.
It returned 1 on the bundled inputs from driving parent
`fc02cfb56d0b8fa8fb82edf9f08c7f6eadf63f59`. Both SHA-256 digests differed.
That navigation export has 2,764 lanes and indexes its connector at 2648 and 2649.
The script prints both measured hashes for inclusion alongside the server build revision.

This check covers source identity. The physical-control tester owns the keyboard
turn and overlapping e-brake capture described in [the DR-01 checkpoint](ROAD_FEEDBACK_AND_STORM_RECOVERY.md).
The vehicle replay owner then needs the capture, matching controls code, and a native
runner with the pinned route inputs to measure wheel contact, clearance and recovery.
The effective room override still requires a separate staging check.
