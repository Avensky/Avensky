# I-5 district exit inventory successor

Independent validation on parent `716f996f21092e48b650cbfff65ae69f685cbf2e`
ran the Road Integration exporter at `d5b9a409a841b33b69df73c57eda9b297ee64c20`
against the same binational_practice graph at `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
The existing validator verified navigation SHA-256
`361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f`.
All six previously missing district feeder links now appear. Including the
opposite approaches gives twelve directed entries and twelve through links.

| Feeder lanes | Branch lane | District | Plan heading change |
| --- | ---: | --- | ---: |
| 3624–3626 | 4922 | Imperial Beach/Palm | 67.17° |
| 10745–10747 | 4922 | Imperial Beach/Palm | 113.57° |
| 3633–3635 | 4865 | Downtown | 113.89° |
| 10688–10690 | 4865 | Downtown | 66.36° |

The standalone test compares bearings computed from navigation endpoints with
the exporter, checks each continuing lane, and verifies all four movements omit
EXIT ONLY. Road Integration owns review of arrow eligibility on the two
approaches above 90° and access classification and sign metadata on all four.
The source fixture leaves physical sign placement and clearance open.

Run from the validation checkout using Node 24:

```sh
git fetch origin d5b9a409a841b33b69df73c57eda9b297ee64c20 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/bay-loop-district-sign-handoff.test.mjs
```

One offline test passed. Independent Validation next checks the assigned arrows
against these same lane pairs when a classified sign receipt is available.
The independent Coronado 4600→4602 native replay still needs the control
trace and an authorized runner.
