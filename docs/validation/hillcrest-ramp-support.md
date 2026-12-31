# Hillcrest ramp entry, lanes 3716 → 4878

Independent Validation followed Road Integration's endpoint report at
`2a143366af6639e4b42f9b5616fe115a869e0d13`. The measured world is
`binational_practice` at `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
Main at `3bd7799e500ea8a146e8cf3c7689478f34548d12` has identical Git
blobs for both the navigation graph and the collider layout.

The standalone test samples a straight line between the saved endpoints at
101 stations, roughly 95 mm apart. From 2 m above the interpolated GPS
height it casts downward against solid non-model geometry using the branch's
Rapier WASM fixture. A second ray isolates the feeder at each position.
Both endpoints match pavement height within 1 mm. At station 64 the first
hit is I-5, 0.677 m below the interpolated height. At station 65 the first
hit is the Washington Street approach, 0.300 m above that height and
**0.988 m above the I-5 surface at the same X/Z**.

Run from the validation branch with Node 24 and the locked frontend
dependencies installed. The first test reproduces the measured baseline.
The second command exits 1 on the 20 mm flush-join screen.

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/hillcrest-ramp-support.test.mjs
REQUIRE_HILLCREST_FLUSH_JOIN=1 node --test scripts/validation/hillcrest-ramp-support.test.mjs
```

Changes from validation parent `426cc4066eefce9f41d4c0faef08dbd870ff9181`
are this checkpoint and the new test. This is a scripted static centerline
survey. Model colliders, the effective shared room and driven wheel contact
are outside its coverage. Road Integration owns review of the directed
connection and its two pavement elevations before native driving. The
original-input Coronado repeat remains pending.
